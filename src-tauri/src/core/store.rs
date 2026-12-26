use std::collections::VecDeque;
use std::time::{SystemTime, UNIX_EPOCH};

use zeroize::Zeroizing;

use super::models::{
    AppSettings, ClipEntry, ContentKind, DeckSnapshot, PasteCapability, PasteMode, PersistedDeck,
    PersistedEntry, QueueItemView, ShortcutBindingStatus, SlotView, StagedCapture,
    StagedClipboardView, TransformMode, TransformResult, MAX_HISTORY_LEN, MAX_LABEL_CHARS,
    MAX_PAYLOAD_BYTES, MAX_QUEUE_LEN, SLOT_COUNT,
};
use super::persistence::migrate_deck;
use super::secrets::{build_preview_with_mode, classify_content, detect_secret, sha256_bytes};
use super::transforms::apply_transform;

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Output prepared by `DeckStore` for the shell layer to copy/inject.
#[derive(Debug)]
pub struct PreparedPaste {
    pub text: Zeroizing<String>,
    pub is_secret: bool,
    pub secret_hash: Option<[u8; 32]>,
    pub transform_used: TransformMode,
    pub transform_fallback: Option<String>,
    pub label: String,
}

#[derive(Debug)]
pub struct BurnReport {
    pub burned_slots: usize,
    pub burned_queue_items: usize,
    pub burned_history_items: usize,
    pub burned_staged: bool,
    pub should_clear_clipboard_hashes: Vec<[u8; 32]>,
}

impl BurnReport {
    pub fn total(&self) -> usize {
        self.burned_slots
            + self.burned_queue_items
            + self.burned_history_items
            + usize::from(self.burned_staged)
    }
}

pub struct DeckStore {
    slots: [Option<ClipEntry>; SLOT_COUNT],
    queue: VecDeque<ClipEntry>,
    history: VecDeque<ClipEntry>,
    staged: Option<StagedCapture>,
    settings: AppSettings,
    paste_capability: PasteCapability,
    shortcuts: Vec<ShortcutBindingStatus>,
    last_secret_clipboard_hash: Option<[u8; 32]>,
    last_persistence_error: Option<String>,
    next_id: u64,
}

impl DeckStore {
    pub fn new(settings: AppSettings, paste_capability: PasteCapability) -> Self {
        Self {
            slots: std::array::from_fn(|_| None),
            queue: VecDeque::new(),
            history: VecDeque::new(),
            staged: None,
            settings: settings.sanitized(),
            paste_capability,
            shortcuts: Vec::new(),
            last_secret_clipboard_hash: None,
            last_persistence_error: None,
            next_id: 1,
        }
    }

    pub fn set_persistence_error(&mut self, err: Option<String>) {
        self.last_persistence_error = err;
    }

    pub fn last_persistence_error(&self) -> Option<&str> {
        self.last_persistence_error.as_deref()
    }

    pub fn settings(&self) -> &AppSettings {
        &self.settings
    }

    pub fn update_settings(&mut self, next: AppSettings) -> AppSettings {
        self.settings = next.sanitized();
        self.settings.clone()
    }

    pub fn set_shortcuts(&mut self, shortcuts: Vec<ShortcutBindingStatus>) {
        self.shortcuts = shortcuts;
    }

    pub fn set_paste_capability(&mut self, capability: PasteCapability) {
        self.paste_capability = capability;
    }

    pub fn paste_mode(&self) -> PasteMode {
        if self.settings.auto_paste {
            self.paste_capability.mode
        } else {
            PasteMode::CopyOnly
        }
    }

    pub fn last_secret_clipboard_hash(&self) -> Option<[u8; 32]> {
        self.last_secret_clipboard_hash
    }

    pub fn clear_secret_clipboard_hash(&mut self) {
        self.last_secret_clipboard_hash = None;
    }

    fn alloc_id(&mut self) -> u64 {
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1).max(1);
        id
    }

    fn make_entry(
        &mut self,
        raw: String,
        label: Option<String>,
        created_at_ms: u64,
        locked: bool,
        manual_override: bool,
    ) -> Result<ClipEntry, String> {
        if raw.trim().is_empty() {
            return Err("Clipboard text is empty.".to_string());
        }
        if raw.len() > MAX_PAYLOAD_BYTES {
            return Err(format!(
                "Payload exceeds {} KB limit.",
                MAX_PAYLOAD_BYTES / 1024
            ));
        }

        let detected = detect_secret(&raw);
        let is_secret = if manual_override {
            // Manual override inverts detection state cleanly.
            detected.is_none()
        } else {
            detected.is_some()
        };
        let secret_type = if is_secret {
            Some(detected.unwrap_or("Manual Secret").to_string())
        } else {
            None
        };
        let kind = classify_content(&raw, is_secret);
        let ttl_seconds = is_secret.then_some(self.settings.secret_ttl_seconds);
        let expires_at_ms = ttl_seconds.map(|ttl| created_at_ms.saturating_add(ttl * 1000));
        // Secrets can never be locked against auto-burn.
        let safe_locked = if is_secret { false } else { locked };

        Ok(ClipEntry {
            id: self.alloc_id(),
            content: Zeroizing::new(raw),
            label: sanitize_label(label),
            kind,
            is_secret,
            secret_type,
            manual_override,
            locked: safe_locked,
            created_at_ms,
            expires_at_ms,
            ttl_seconds,
        })
    }

    /// Record a copy/store event into the bounded history ring buffer, deduplicating exact matches.
    pub fn record_history(&mut self, raw: String, now_ms: u64) -> bool {
        if raw.trim().is_empty() || raw.len() > MAX_PAYLOAD_BYTES {
            return false;
        }
        if let Some(pos) = self
            .history
            .iter()
            .position(|h| h.content.as_str() == raw.as_str())
        {
            if let Some(mut existing) = self.history.remove(pos) {
                existing.created_at_ms = now_ms;
                if existing.is_secret {
                    let ttl = self.settings.secret_ttl_seconds;
                    existing.ttl_seconds = Some(ttl);
                    existing.expires_at_ms = Some(now_ms.saturating_add(ttl * 1000));
                }
                let is_secret = existing.is_secret;
                self.history.push_front(existing);
                return is_secret;
            }
        }
        let Ok(entry) = self.make_entry(raw, None, now_ms, false, false) else {
            return false;
        };
        let is_secret = entry.is_secret;
        self.history.push_front(entry);
        while self.history.len() > MAX_HISTORY_LEN {
            self.history.pop_back();
        }
        is_secret
    }

    /// Snapshot current OS clipboard text once into RAM to eliminate preview-vs-commit races.
    pub fn stage_clipboard(
        &mut self,
        text_result: Result<String, String>,
        now_ms: u64,
    ) -> StagedClipboardView {
        let capture_id = self.alloc_id();
        let capture = match text_result {
            Ok(raw) if raw.trim().is_empty() => StagedCapture {
                capture_id,
                content: None,
                byte_len: 0,
                is_secret: false,
                secret_type: None,
                kind: ContentKind::Text,
                captured_at_ms: now_ms,
                empty_reason: Some("Clipboard is empty.".to_string()),
            },
            Ok(raw) if raw.len() > MAX_PAYLOAD_BYTES => StagedCapture {
                capture_id,
                content: None,
                byte_len: raw.len(),
                is_secret: false,
                secret_type: None,
                kind: ContentKind::Text,
                captured_at_ms: now_ms,
                empty_reason: Some(format!(
                    "Clipboard exceeds {} KB limit.",
                    MAX_PAYLOAD_BYTES / 1024
                )),
            },
            Ok(raw) => {
                let detected = detect_secret(&raw);
                let is_secret = detected.is_some();
                let kind = classify_content(&raw, is_secret);
                let byte_len = raw.len();
                StagedCapture {
                    capture_id,
                    content: Some(Zeroizing::new(raw)),
                    byte_len,
                    is_secret,
                    secret_type: detected.map(str::to_string),
                    kind,
                    captured_at_ms: now_ms,
                    empty_reason: None,
                }
            }
            Err(_) => StagedCapture {
                capture_id,
                content: None,
                byte_len: 0,
                is_secret: false,
                secret_type: None,
                kind: ContentKind::Text,
                captured_at_ms: now_ms,
                empty_reason: Some("Clipboard has no text (image, file, or empty).".to_string()),
            },
        };

        let staged_text_for_history = capture.content.as_ref().map(|z| z.to_string());
        let view = staged_to_view(&capture, self.settings.strict_secret_mask);
        self.staged = Some(capture);
        if let Some(txt) = staged_text_for_history {
            self.record_history(txt, now_ms);
        }
        view
    }

    pub fn clear_staged(&mut self) {
        self.staged = None;
    }

    pub fn commit_staged_to_slot(
        &mut self,
        capture_id: u64,
        slot_index: usize,
        now_ms: u64,
    ) -> Result<bool, String> {
        validate_slot_index(slot_index)?;
        if self.slots[slot_index].as_ref().is_some_and(|s| s.locked) {
            return Err(format!(
                "Slot {} is locked. Unlock before overwriting.",
                slot_index + 1
            ));
        }
        let content = self
            .staged
            .as_ref()
            .filter(|c| c.capture_id == capture_id)
            .and_then(|c| c.content.as_ref())
            .ok_or_else(|| "Staged clipboard expired or has no text.".to_string())?
            .to_string();

        let entry = self.make_entry(content.clone(), None, now_ms, false, false)?;
        let is_secret = entry.is_secret;
        self.slots[slot_index] = Some(entry);
        self.record_history(content, now_ms);
        Ok(is_secret)
    }

    pub fn commit_staged_to_queue(&mut self, capture_id: u64, now_ms: u64) -> Result<bool, String> {
        if self.queue.len() >= MAX_QUEUE_LEN {
            return Err(format!("Zipper queue is full (max {MAX_QUEUE_LEN} items)."));
        }
        let content = self
            .staged
            .as_ref()
            .filter(|c| c.capture_id == capture_id)
            .and_then(|c| c.content.as_ref())
            .ok_or_else(|| "Staged clipboard expired or has no text.".to_string())?
            .to_string();

        let entry = self.make_entry(content.clone(), None, now_ms, false, false)?;
        let is_secret = entry.is_secret;
        self.queue.push_back(entry);
        self.record_history(content, now_ms);
        Ok(is_secret)
    }

    pub fn store_slot(
        &mut self,
        slot_index: usize,
        content: String,
        now_ms: u64,
    ) -> Result<bool, String> {
        validate_slot_index(slot_index)?;
        if self.slots[slot_index].as_ref().is_some_and(|s| s.locked) {
            return Err(format!(
                "Slot {} is locked. Unlock before overwriting.",
                slot_index + 1
            ));
        }
        let entry = self.make_entry(content.clone(), None, now_ms, false, false)?;
        let is_secret = entry.is_secret;
        self.slots[slot_index] = Some(entry);
        self.record_history(content, now_ms);
        Ok(is_secret)
    }

    pub fn enqueue_raw(&mut self, content: String, now_ms: u64) -> Result<bool, String> {
        if self.queue.len() >= MAX_QUEUE_LEN {
            return Err(format!("Zipper queue is full (max {MAX_QUEUE_LEN} items)."));
        }
        let entry = self.make_entry(content.clone(), None, now_ms, false, false)?;
        let is_secret = entry.is_secret;
        self.queue.push_back(entry);
        self.record_history(content, now_ms);
        Ok(is_secret)
    }

    pub fn set_slot_label(
        &mut self,
        slot_index: usize,
        label: Option<String>,
    ) -> Result<Option<String>, String> {
        validate_slot_index(slot_index)?;
        let slot = self.slots[slot_index]
            .as_mut()
            .ok_or_else(|| format!("Slot {} is empty.", slot_index + 1))?;
        slot.label = sanitize_label(label);
        Ok(slot.label.clone())
    }

    pub fn delete_history_item(&mut self, id: u64) -> Option<[u8; 32]> {
        let pos = self.history.iter().position(|h| h.id == id)?;
        let removed = self.history.remove(pos)?;
        removed
            .is_secret
            .then(|| sha256_bytes(removed.content.as_str()))
    }

    pub fn clear_history(&mut self) -> Vec<[u8; 32]> {
        let mut hashes = Vec::new();
        while let Some(entry) = self.history.pop_front() {
            if entry.is_secret {
                hashes.push(sha256_bytes(entry.content.as_str()));
            }
        }
        hashes
    }

    pub fn pin_history_to_slot(
        &mut self,
        id: u64,
        slot_index: usize,
        now_ms: u64,
    ) -> Result<bool, String> {
        validate_slot_index(slot_index)?;
        if self.slots[slot_index].as_ref().is_some_and(|s| s.locked) {
            return Err(format!(
                "Slot {} is locked. Unlock before overwriting.",
                slot_index + 1
            ));
        }
        let content = self
            .history
            .iter()
            .find(|h| h.id == id)
            .ok_or_else(|| "History item not found.".to_string())?
            .content
            .to_string();
        let entry = self.make_entry(content, None, now_ms, false, false)?;
        let is_secret = entry.is_secret;
        self.slots[slot_index] = Some(entry);
        Ok(is_secret)
    }

    pub fn prepare_paste_history(
        &mut self,
        id: u64,
        mode: TransformMode,
    ) -> Result<PreparedPaste, String> {
        let entry = self
            .history
            .iter()
            .find(|h| h.id == id)
            .ok_or_else(|| "History item not found.".to_string())?;
        let prepared = build_prepared_paste(entry, mode, "History".to_string());
        if prepared.is_secret {
            self.last_secret_clipboard_hash = prepared.secret_hash;
        } else {
            self.last_secret_clipboard_hash = None;
        }
        Ok(prepared)
    }

    pub fn toggle_lock_slot(&mut self, slot_index: usize) -> Result<bool, String> {
        validate_slot_index(slot_index)?;
        let slot = self.slots[slot_index]
            .as_mut()
            .ok_or_else(|| format!("Slot {} is empty.", slot_index + 1))?;
        if slot.is_secret {
            return Err(
                "Secret slots cannot be locked (auto-burn always takes precedence).".to_string(),
            );
        }
        slot.locked = !slot.locked;
        Ok(slot.locked)
    }

    pub fn toggle_secret_override(
        &mut self,
        slot_index: usize,
        now_ms: u64,
    ) -> Result<bool, String> {
        validate_slot_index(slot_index)?;
        let slot = self.slots[slot_index]
            .as_mut()
            .ok_or_else(|| format!("Slot {} is empty.", slot_index + 1))?;
        let next_secret = !slot.is_secret;
        let detected = detect_secret(&slot.content);
        slot.is_secret = next_secret;
        slot.manual_override = next_secret != detected.is_some();
        if next_secret {
            slot.secret_type = Some(detected.unwrap_or("Manual Secret").to_string());
            slot.kind = ContentKind::Secret;
            slot.locked = false;
            slot.ttl_seconds = Some(self.settings.secret_ttl_seconds);
            slot.expires_at_ms =
                Some(now_ms.saturating_add(self.settings.secret_ttl_seconds * 1000));
        } else {
            slot.secret_type = None;
            slot.kind = classify_content(&slot.content, false);
            slot.ttl_seconds = None;
            slot.expires_at_ms = None;
        }
        Ok(slot.is_secret)
    }

    pub fn clear_slot(&mut self, slot_index: usize) -> Result<Option<[u8; 32]>, String> {
        validate_slot_index(slot_index)?;
        let removed = self.slots[slot_index].take();
        Ok(removed.and_then(|entry| {
            entry
                .is_secret
                .then(|| sha256_bytes(entry.content.as_str()))
        }))
    }

    pub fn clear_zipper(&mut self) -> Vec<[u8; 32]> {
        let mut hashes = Vec::new();
        while let Some(entry) = self.queue.pop_front() {
            if entry.is_secret {
                hashes.push(sha256_bytes(entry.content.as_str()));
            }
        }
        hashes
    }

    /// Preview a transform safely in Rust by slot index.
    ///
    /// Plaintext secrets never cross IPC into WebView JS.
    pub fn preview_slot_transform(
        &self,
        slot_index: usize,
        mode: TransformMode,
    ) -> Result<TransformResult, String> {
        validate_slot_index(slot_index)?;
        let slot = self.slots[slot_index]
            .as_ref()
            .ok_or_else(|| format!("Slot {} is empty.", slot_index + 1))?;

        if slot.is_secret {
            let applied = if mode == TransformMode::Raw {
                true
            } else {
                apply_transform(&slot.content, mode).applied
            };
            return Ok(TransformResult {
                mode,
                output: if applied {
                    format!(
                        "[SECRET REDACTED — {} transform ready for paste]",
                        mode.as_label()
                    )
                } else {
                    "[SECRET REDACTED — transform unavailable for this payload]".to_string()
                },
                applied,
                redacted: true,
                fallback_reason: if applied {
                    None
                } else {
                    Some(format!(
                        "{} transform does not apply to this secret.",
                        mode.as_label()
                    ))
                },
                warning: Some("Secret stays masked inside Rust memory.".to_string()),
            });
        }

        Ok(apply_transform(&slot.content, mode))
    }

    pub fn prepare_paste_slot(
        &mut self,
        slot_index: usize,
        mode: TransformMode,
    ) -> Result<PreparedPaste, String> {
        validate_slot_index(slot_index)?;
        let slot = self.slots[slot_index]
            .as_ref()
            .ok_or_else(|| format!("Slot {} is empty.", slot_index + 1))?;
        let prepared = build_prepared_paste(slot, mode, format!("Slot {}", slot_index + 1));
        if prepared.is_secret {
            self.last_secret_clipboard_hash = prepared.secret_hash;
        } else {
            self.last_secret_clipboard_hash = None;
        }
        Ok(prepared)
    }

    pub fn prepare_pop_zipper(&mut self, mode: TransformMode) -> Result<PreparedPaste, String> {
        let entry = self
            .queue
            .pop_front()
            .ok_or_else(|| "Zipper queue is empty.".to_string())?;
        let prepared = build_prepared_paste(&entry, mode, "Zipper #1".to_string());
        if prepared.is_secret {
            self.last_secret_clipboard_hash = prepared.secret_hash;
        } else {
            self.last_secret_clipboard_hash = None;
        }
        Ok(prepared)
    }

    /// Immediately purge and zeroize every secret across slots, queue, history, and staged capture.
    pub fn burn_all_secrets(&mut self) -> BurnReport {
        let mut burned_slots = 0usize;
        let mut burned_queue_items = 0usize;
        let mut burned_history_items = 0usize;
        let mut burned_staged = false;
        let mut hashes = Vec::new();

        for slot_opt in &mut self.slots {
            if slot_opt.as_ref().is_some_and(|s| s.is_secret) {
                if let Some(entry) = slot_opt.take() {
                    hashes.push(sha256_bytes(entry.content.as_str()));
                    burned_slots += 1;
                }
            }
        }

        let mut kept_queue = VecDeque::with_capacity(self.queue.len());
        while let Some(entry) = self.queue.pop_front() {
            if entry.is_secret {
                hashes.push(sha256_bytes(entry.content.as_str()));
                burned_queue_items += 1;
            } else {
                kept_queue.push_back(entry);
            }
        }
        self.queue = kept_queue;

        let mut kept_history = VecDeque::with_capacity(self.history.len());
        while let Some(entry) = self.history.pop_front() {
            if entry.is_secret {
                hashes.push(sha256_bytes(entry.content.as_str()));
                burned_history_items += 1;
            } else {
                kept_history.push_back(entry);
            }
        }
        self.history = kept_history;

        if self.staged.as_ref().is_some_and(|s| s.is_secret) {
            if let Some(staged) = self.staged.take() {
                if let Some(c) = staged.content {
                    hashes.push(sha256_bytes(c.as_str()));
                }
                burned_staged = true;
            }
        }

        if let Some(last) = self.last_secret_clipboard_hash.take() {
            if !hashes.contains(&last) {
                hashes.push(last);
            }
        }

        BurnReport {
            burned_slots,
            burned_queue_items,
            burned_history_items,
            burned_staged,
            should_clear_clipboard_hashes: hashes,
        }
    }

    /// Expire any secret entries whose wall-clock deadline has passed.
    pub fn expire_due(&mut self, now_ms: u64) -> BurnReport {
        let mut burned_slots = 0usize;
        let mut burned_queue_items = 0usize;
        let mut burned_history_items = 0usize;
        let mut hashes = Vec::new();

        for slot_opt in &mut self.slots {
            let expired = slot_opt
                .as_ref()
                .and_then(|s| s.expires_at_ms)
                .is_some_and(|exp| exp <= now_ms);
            if expired {
                if let Some(entry) = slot_opt.take() {
                    hashes.push(sha256_bytes(entry.content.as_str()));
                    burned_slots += 1;
                }
            }
        }

        let mut kept = VecDeque::with_capacity(self.queue.len());
        while let Some(entry) = self.queue.pop_front() {
            if entry.expires_at_ms.is_some_and(|exp| exp <= now_ms) {
                hashes.push(sha256_bytes(entry.content.as_str()));
                burned_queue_items += 1;
            } else {
                kept.push_back(entry);
            }
        }
        self.queue = kept;

        let mut kept_history = VecDeque::with_capacity(self.history.len());
        while let Some(entry) = self.history.pop_front() {
            if entry.expires_at_ms.is_some_and(|exp| exp <= now_ms) {
                hashes.push(sha256_bytes(entry.content.as_str()));
                burned_history_items += 1;
            } else {
                kept_history.push_back(entry);
            }
        }
        self.history = kept_history;

        BurnReport {
            burned_slots,
            burned_queue_items,
            burned_history_items,
            burned_staged: false,
            should_clear_clipboard_hashes: hashes,
        }
    }

    pub fn next_expiry_ms(&self) -> Option<u64> {
        self.slots
            .iter()
            .flatten()
            .filter_map(|s| s.expires_at_ms)
            .chain(self.queue.iter().filter_map(|q| q.expires_at_ms))
            .chain(self.history.iter().filter_map(|h| h.expires_at_ms))
            .min()
    }

    pub fn snapshot(&self) -> DeckSnapshot {
        let strict = self.settings.strict_secret_mask;
        let slots: Vec<Option<SlotView>> = self
            .slots
            .iter()
            .enumerate()
            .map(|(index, entry_opt)| {
                entry_opt
                    .as_ref()
                    .map(|e| entry_to_slot_view(index, e, strict))
            })
            .collect();

        let queue: Vec<QueueItemView> = self
            .queue
            .iter()
            .map(|e| entry_to_queue_view(e, strict))
            .collect();
        let history: Vec<QueueItemView> = self
            .history
            .iter()
            .map(|e| entry_to_queue_view(e, strict))
            .collect();
        let secret_count = self.slots.iter().flatten().filter(|s| s.is_secret).count()
            + self.queue.iter().filter(|q| q.is_secret).count()
            + self.history.iter().filter(|h| h.is_secret).count();

        DeckSnapshot {
            slots,
            queue,
            history,
            staged: self.staged.as_ref().map(|c| staged_to_view(c, strict)),
            settings: self.settings.clone(),
            paste_capability: self.paste_capability.clone(),
            shortcuts: self.shortcuts.clone(),
            secret_count,
            next_expiry_ms: self.next_expiry_ms(),
            last_persistence_error: self.last_persistence_error.clone(),
        }
    }

    /// Export strictly non-secret slots, queue, and history as formatted JSON.
    pub fn export_non_secret_json(&self) -> Result<String, String> {
        serde_json::to_string_pretty(&self.to_persisted_deck())
            .map_err(|e| format!("Failed to serialize deck export: {e}"))
    }

    /// Import non-secret deck JSON, migrating schema and skipping secrets and locked slots.
    pub fn import_non_secret_json(&mut self, raw_json: &str) -> Result<usize, String> {
        let parsed: PersistedDeck =
            serde_json::from_str(raw_json).map_err(|e| format!("Invalid deck JSON: {e}"))?;
        let migrated = migrate_deck(parsed)?;
        let mut imported = 0usize;

        for (idx, item_opt) in migrated.slots.into_iter().take(SLOT_COUNT).enumerate() {
            if let Some(item) = item_opt {
                if self.slots[idx].as_ref().is_some_and(|s| s.locked) {
                    continue;
                }
                if let Ok(entry) = self.make_entry(
                    item.content,
                    item.label,
                    item.created_at_ms,
                    item.locked,
                    item.manual_override,
                ) {
                    if !entry.is_secret {
                        self.slots[idx] = Some(entry);
                        imported += 1;
                    }
                }
            }
        }

        for item in migrated.history.into_iter().take(MAX_HISTORY_LEN).rev() {
            if self.history.len() >= MAX_HISTORY_LEN {
                break;
            }
            if detect_secret(&item.content).is_some() {
                continue;
            }
            let exists = self
                .history
                .iter()
                .any(|h| h.content.as_str() == item.content.as_str());
            if !exists {
                if let Ok(entry) = self.make_entry(
                    item.content,
                    None,
                    item.created_at_ms,
                    false,
                    item.manual_override,
                ) {
                    if !entry.is_secret {
                        self.history.push_front(entry);
                        imported += 1;
                    }
                }
            }
        }

        while self.history.len() > MAX_HISTORY_LEN {
            self.history.pop_back();
        }

        Ok(imported)
    }

    /// Serialize strictly non-secret items for disk persistence.
    pub fn to_persisted_deck(&self) -> PersistedDeck {
        let slots = self
            .slots
            .iter()
            .map(|entry_opt| {
                entry_opt.as_ref().and_then(|entry| {
                    if entry.is_secret {
                        None
                    } else {
                        Some(PersistedEntry {
                            content: entry.content.to_string(),
                            label: entry.label.clone(),
                            locked: entry.locked,
                            manual_override: entry.manual_override,
                            created_at_ms: entry.created_at_ms,
                        })
                    }
                })
            })
            .collect();

        let queue = self
            .queue
            .iter()
            .filter(|entry| !entry.is_secret)
            .map(|entry| PersistedEntry {
                content: entry.content.to_string(),
                label: None,
                locked: false,
                manual_override: entry.manual_override,
                created_at_ms: entry.created_at_ms,
            })
            .collect();

        let history = self
            .history
            .iter()
            .filter(|entry| !entry.is_secret)
            .map(|entry| PersistedEntry {
                content: entry.content.to_string(),
                label: None,
                locked: false,
                manual_override: entry.manual_override,
                created_at_ms: entry.created_at_ms,
            })
            .collect();

        PersistedDeck {
            schema_version: 2,
            slots,
            queue,
            history,
        }
    }

    /// Restore persisted non-secret items, re-running secret detection defensively.
    pub fn load_persisted_deck(&mut self, deck: PersistedDeck) {
        for (idx, item_opt) in deck.slots.into_iter().take(SLOT_COUNT).enumerate() {
            if let Some(item) = item_opt {
                if let Ok(entry) = self.make_entry(
                    item.content,
                    item.label,
                    item.created_at_ms,
                    item.locked,
                    item.manual_override,
                ) {
                    if !entry.is_secret {
                        self.slots[idx] = Some(entry);
                    }
                }
            }
        }
        for item in deck.queue.into_iter().take(MAX_QUEUE_LEN) {
            if let Ok(entry) = self.make_entry(
                item.content,
                None,
                item.created_at_ms,
                false,
                item.manual_override,
            ) {
                if !entry.is_secret {
                    self.queue.push_back(entry);
                }
            }
        }
        for item in deck.history.into_iter().take(MAX_HISTORY_LEN) {
            if let Ok(entry) = self.make_entry(
                item.content,
                None,
                item.created_at_ms,
                false,
                item.manual_override,
            ) {
                if !entry.is_secret {
                    self.history.push_back(entry);
                }
            }
        }
    }
}

fn sanitize_label(label: Option<String>) -> Option<String> {
    let trimmed = label?.trim().replace(['\n', '\r'], " ");
    if trimmed.is_empty() {
        return None;
    }
    let clamped: String = trimmed.chars().take(MAX_LABEL_CHARS).collect();
    Some(clamped)
}

fn validate_slot_index(slot_index: usize) -> Result<(), String> {
    if slot_index >= SLOT_COUNT {
        return Err(format!(
            "Slot index {slot_index} is out of range (expected 0..{}).",
            SLOT_COUNT - 1
        ));
    }
    Ok(())
}

fn build_prepared_paste(entry: &ClipEntry, mode: TransformMode, label: String) -> PreparedPaste {
    let result = apply_transform(&entry.content, mode);
    let (final_text, transform_used, transform_fallback) = if result.applied {
        (result.output, mode, None)
    } else {
        (
            entry.content.to_string(),
            TransformMode::Raw,
            result.fallback_reason,
        )
    };
    let secret_hash = entry.is_secret.then(|| sha256_bytes(&final_text));
    PreparedPaste {
        text: Zeroizing::new(final_text),
        is_secret: entry.is_secret,
        secret_hash,
        transform_used,
        transform_fallback,
        label,
    }
}

fn entry_to_slot_view(index: usize, entry: &ClipEntry, strict_mask: bool) -> SlotView {
    SlotView {
        index,
        id: entry.id,
        preview: build_preview_with_mode(&entry.content, entry.is_secret, strict_mask),
        label: entry.label.clone(),
        kind: entry.kind,
        locked: entry.locked,
        is_secret: entry.is_secret,
        secret_type: entry.secret_type.clone(),
        manual_override: entry.manual_override,
        created_at_ms: entry.created_at_ms,
        expires_at_ms: entry.expires_at_ms,
        ttl_seconds: entry.ttl_seconds,
    }
}

fn entry_to_queue_view(entry: &ClipEntry, strict_mask: bool) -> QueueItemView {
    QueueItemView {
        id: entry.id,
        preview: build_preview_with_mode(&entry.content, entry.is_secret, strict_mask),
        kind: entry.kind,
        is_secret: entry.is_secret,
        secret_type: entry.secret_type.clone(),
        created_at_ms: entry.created_at_ms,
        expires_at_ms: entry.expires_at_ms,
        ttl_seconds: entry.ttl_seconds,
    }
}

fn staged_to_view(capture: &StagedCapture, strict_mask: bool) -> StagedClipboardView {
    let preview = capture
        .content
        .as_ref()
        .map(|c| build_preview_with_mode(c, capture.is_secret, strict_mask))
        .unwrap_or_default();
    StagedClipboardView {
        capture_id: capture.capture_id,
        preview,
        byte_len: capture.byte_len,
        is_secret: capture.is_secret,
        secret_type: capture.secret_type.clone(),
        kind: capture.kind,
        captured_at_ms: capture.captured_at_ms,
        empty_reason: capture.empty_reason.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_store() -> DeckStore {
        DeckStore::new(
            AppSettings::default(),
            PasteCapability {
                mode: PasteMode::CopyOnly,
                platform: "test".to_string(),
                reason: None,
            },
        )
    }

    fn fake_stripe_key() -> String {
        ["sk", "live", "51ABCdef12345678909f2a"].join("_")
    }

    #[test]
    fn store_and_lock_prevent_overwrite_until_unlocked() {
        let mut store = test_store();
        store.store_slot(0, "hello".to_string(), 1000).unwrap();
        assert!(store.toggle_lock_slot(0).unwrap());
        assert!(store.store_slot(0, "overwrite".to_string(), 2000).is_err());
        assert!(!store.toggle_lock_slot(0).unwrap());
        store.store_slot(0, "overwrite".to_string(), 3000).unwrap();
        let snap = store.snapshot();
        assert_eq!(snap.slots[0].as_ref().unwrap().preview, "overwrite");
    }

    #[test]
    fn validates_slot_bounds() {
        let mut store = test_store();
        assert!(store.store_slot(9, "oops".to_string(), 1000).is_err());
        assert!(store.clear_slot(12).is_err());
    }

    #[test]
    fn secrets_are_masked_cannot_lock_and_redacted_in_preview() {
        let mut store = test_store();
        let secret = fake_stripe_key();
        assert!(store.store_slot(2, secret.clone(), 1000).unwrap());
        assert!(store.toggle_lock_slot(2).is_err());

        let snap = store.snapshot();
        let slot = snap.slots[2].as_ref().unwrap();
        assert!(slot.is_secret);
        assert!(!slot.preview.contains("51ABCdef"));
        assert_eq!(snap.secret_count, 2); // slot + RAM-only history entry

        let preview = store.preview_slot_transform(2, TransformMode::Raw).unwrap();
        assert!(preview.redacted);
        assert!(!preview.output.contains("51ABCdef"));
    }

    #[test]
    fn manual_secret_override_toggles_shield_and_expiry() {
        let mut store = test_store();
        store
            .store_slot(1, "internal-staging-token".to_string(), 1000)
            .unwrap();
        assert!(!store.snapshot().slots[1].as_ref().unwrap().is_secret);

        assert!(store.toggle_secret_override(1, 2000).unwrap());
        let shielded = store.snapshot().slots[1].as_ref().unwrap().clone();
        assert!(shielded.is_secret);
        assert!(shielded.manual_override);
        assert!(shielded.expires_at_ms.is_some());

        assert!(!store.toggle_secret_override(1, 3000).unwrap());
        let unshielded = store.snapshot().slots[1].as_ref().unwrap().clone();
        assert!(!unshielded.is_secret);
        assert!(unshielded.expires_at_ms.is_none());
    }

    #[test]
    fn zipper_queue_protects_secrets_and_pops_fifo() {
        let mut store = test_store();
        store
            .enqueue_raw("client_id_123".to_string(), 1000)
            .unwrap();
        assert!(store.enqueue_raw(fake_stripe_key(), 1000).unwrap());
        store
            .enqueue_raw("https://cb.example.com".to_string(), 1000)
            .unwrap();

        let snap = store.snapshot();
        assert_eq!(snap.queue.len(), 3);
        assert_eq!(snap.secret_count, 2); // queue item + RAM-only history entry
        assert!(snap.queue[1].is_secret);
        assert!(!snap.queue[1].preview.contains("51ABCdef"));

        let first = store.prepare_pop_zipper(TransformMode::Raw).unwrap();
        assert_eq!(first.text.as_str(), "client_id_123");
        let second = store.prepare_pop_zipper(TransformMode::Raw).unwrap();
        assert!(second.is_secret);
        assert!(store.last_secret_clipboard_hash().is_some());
    }

    #[test]
    fn expire_due_burns_expired_slots_queue_and_history_items() {
        let mut store = test_store();
        store.store_slot(0, fake_stripe_key(), 1_000).unwrap();
        store.enqueue_raw(fake_stripe_key(), 1_000).unwrap();
        store
            .store_slot(1, "persistent note".to_string(), 1_000)
            .unwrap();

        assert_eq!(store.next_expiry_ms(), Some(301_000));
        let none = store.expire_due(200_000);
        assert_eq!(none.total(), 0);

        let report = store.expire_due(301_000);
        assert_eq!(report.burned_slots, 1);
        assert_eq!(report.burned_queue_items, 1);
        assert_eq!(report.burned_history_items, 1); // deduplicated in history
        assert_eq!(report.should_clear_clipboard_hashes.len(), 3);
        assert!(store.snapshot().slots[0].is_none());
        assert!(store.snapshot().slots[1].is_some());
        assert!(store.snapshot().queue.is_empty());
        assert_eq!(store.snapshot().history.len(), 1);
    }

    #[test]
    fn atomic_staged_clipboard_prevents_toctou_and_handles_non_text() {
        let mut store = test_store();
        let view = store.stage_clipboard(Ok("captured value".to_string()), 500);
        assert!(view.empty_reason.is_none());

        assert!(store
            .commit_staged_to_slot(view.capture_id + 99, 0, 600)
            .is_err());
        store
            .commit_staged_to_slot(view.capture_id, 0, 600)
            .unwrap();
        assert_eq!(
            store.snapshot().slots[0].as_ref().unwrap().preview,
            "captured value"
        );

        let empty = store.stage_clipboard(Err("image".to_string()), 700);
        assert!(empty.empty_reason.is_some());
        assert!(store.commit_staged_to_queue(empty.capture_id, 700).is_err());
    }

    #[test]
    fn persistence_excludes_all_secrets_from_slots_queue_and_history() {
        let mut store = test_store();
        store.store_slot(0, "safe json".to_string(), 1000).unwrap();
        store.store_slot(1, fake_stripe_key(), 1000).unwrap();
        store.enqueue_raw("safe queued".to_string(), 1000).unwrap();
        store.enqueue_raw(fake_stripe_key(), 1000).unwrap();

        let persisted = store.to_persisted_deck();
        assert_eq!(persisted.schema_version, 2);
        assert!(persisted.slots[0].is_some());
        assert!(persisted.slots[1].is_none());
        assert_eq!(persisted.queue.len(), 1);
        assert_eq!(persisted.queue[0].content, "safe queued");
        assert_eq!(persisted.history.len(), 2);
        assert!(persisted
            .history
            .iter()
            .all(|h| !h.content.contains("51ABCdef")));
    }

    #[test]
    fn json_snapshot_serializes_with_camel_case_contract() {
        let mut store = test_store();
        store
            .store_slot(0, r#"{"hello":"world"}"#.to_string(), 1234)
            .unwrap();
        let json = serde_json::to_value(store.snapshot()).unwrap();
        assert!(json.get("pasteCapability").is_some());
        assert!(json.get("secretCount").is_some());
        assert!(json.get("nextExpiryMs").is_some());
        assert!(json.get("history").is_some());
        assert!(json.get("lastPersistenceError").is_some());
        assert!(json["slots"][0].get("createdAtMs").is_some());
        assert!(json["slots"][0].get("isSecret").is_some());
        assert!(json["slots"][0].get("label").is_some());
    }

    #[test]
    fn settings_sanitize_clamps_ttl_and_delay() {
        let s = AppSettings {
            toggle_chord: "  ".to_string(),
            pop_chord: "Ctrl+Alt+Z".to_string(),
            secret_ttl_seconds: 5,
            paste_delay_ms: 9999,
            auto_paste: true,
            theme: super::super::models::ThemeMode::Light,
            strict_secret_mask: true,
            reduced_motion: true,
            watch_clipboard: false,
        }
        .sanitized();
        assert!(!s.toggle_chord.is_empty());
        assert_eq!(s.pop_chord, "Ctrl+Alt+Z");
        assert_eq!(s.secret_ttl_seconds, 30);
        assert_eq!(s.paste_delay_ms, 500);
        assert!(s.strict_secret_mask);
        assert!(s.reduced_motion);
        assert!(!s.watch_clipboard);

        // Legacy settings JSON without watchClipboard should default to true.
        let legacy: AppSettings = serde_json::from_str(
            r#"{"toggleChord":"Ctrl+Alt+V","popChord":"Ctrl+Alt+Q","secretTtlSeconds":300,"pasteDelayMs":90,"autoPaste":true,"theme":"dark"}"#,
        )
        .unwrap();
        assert!(legacy.watch_clipboard);
    }

    #[test]
    fn queue_enforces_max_len_and_payload_size_limit() {
        let mut store = test_store();
        for i in 0..MAX_QUEUE_LEN {
            store.enqueue_raw(format!("item-{i}"), 1000).unwrap();
        }
        assert!(store.enqueue_raw("overflow".to_string(), 1000).is_err());

        let huge = "a".repeat(MAX_PAYLOAD_BYTES + 1);
        assert!(store.store_slot(0, huge, 1000).is_err());
    }

    #[test]
    fn prepare_paste_falls_back_gracefully_when_transform_fails() {
        let mut store = test_store();
        store.store_slot(0, "plain text".to_string(), 1000).unwrap();
        let prep = store.prepare_paste_slot(0, TransformMode::Ts).unwrap();
        assert_eq!(prep.transform_used, TransformMode::Raw);
        assert!(prep.transform_fallback.is_some());
        assert_eq!(prep.text.as_str(), "plain text");
    }

    #[test]
    fn burn_all_secrets_clears_slots_queue_history_and_staged() {
        let mut store = test_store();
        let secret = fake_stripe_key();
        store.store_slot(0, secret.clone(), 1000).unwrap();
        store.store_slot(1, "keep me".to_string(), 1000).unwrap();
        store.enqueue_raw(secret.clone(), 1000).unwrap();
        store.stage_clipboard(Ok(secret), 1000);

        let report = store.burn_all_secrets();
        assert_eq!(report.burned_slots, 1);
        assert_eq!(report.burned_queue_items, 1);
        assert_eq!(report.burned_history_items, 1);
        assert!(report.burned_staged);
        assert_eq!(store.snapshot().secret_count, 0);
        assert!(store.snapshot().slots[0].is_none());
        assert!(store.snapshot().slots[1].is_some());
        assert!(store.snapshot().queue.is_empty());
        assert!(store.snapshot().staged.is_none());
    }

    #[test]
    fn history_deduplicates_caps_pins_and_deletes() {
        let mut store = test_store();
        store.record_history("first".to_string(), 100);
        store.record_history("second".to_string(), 200);
        store.record_history("first".to_string(), 300);
        assert_eq!(store.snapshot().history.len(), 2);
        assert_eq!(store.snapshot().history[0].preview, "first");

        let id = store.snapshot().history[0].id;
        store.pin_history_to_slot(id, 4, 400).unwrap();
        assert_eq!(store.snapshot().slots[4].as_ref().unwrap().preview, "first");
        store.delete_history_item(id);
        assert_eq!(store.snapshot().history.len(), 1);

        for i in 0..MAX_HISTORY_LEN + 10 {
            store.record_history(format!("entry-{i}"), 500 + i as u64);
        }
        assert_eq!(store.snapshot().history.len(), MAX_HISTORY_LEN);
    }

    #[test]
    fn set_slot_label_sanitizes_and_clamps() {
        let mut store = test_store();
        store
            .store_slot(0, "https://api.example.com".to_string(), 1000)
            .unwrap();
        let saved = store
            .set_slot_label(0, Some("  API\nEndpoint Very Long Name Here  ".to_string()))
            .unwrap();
        assert_eq!(saved.as_deref().unwrap().chars().count(), MAX_LABEL_CHARS);
        assert!(!saved.as_deref().unwrap().contains('\n'));
        assert!(store
            .set_slot_label(0, Some("   ".to_string()))
            .unwrap()
            .is_none());
        assert!(store.set_slot_label(5, Some("Empty".to_string())).is_err());
    }

    #[test]
    fn strict_secret_mask_redacts_slots_queue_history_and_staged() {
        let mut store = test_store();
        let secret = fake_stripe_key();
        store.store_slot(0, secret.clone(), 1000).unwrap();
        store.enqueue_raw(secret.clone(), 1000).unwrap();
        store.stage_clipboard(Ok(secret), 1000);

        let mut next = store.settings().clone();
        next.strict_secret_mask = true;
        store.update_settings(next);

        let snap = store.snapshot();
        assert_eq!(snap.slots[0].as_ref().unwrap().preview, "••••••••••••••••");
        assert_eq!(snap.queue[0].preview, "••••••••••••••••");
        assert_eq!(snap.history[0].preview, "••••••••••••••••");
        assert_eq!(snap.staged.as_ref().unwrap().preview, "••••••••••••••••");
    }

    #[test]
    fn export_and_import_exclude_secrets_and_respect_locks() {
        let mut src = test_store();
        let secret = fake_stripe_key();
        src.store_slot(0, "SELECT 1;".to_string(), 100).unwrap();
        src.store_slot(1, secret.clone(), 100).unwrap();
        src.record_history("docker ps".to_string(), 200);
        let exported = src.export_non_secret_json().unwrap();
        assert!(!exported.contains(&secret));

        // Inject a secret maliciously into JSON to ensure import drops it defensively.
        let mut parsed: PersistedDeck = serde_json::from_str(&exported).unwrap();
        parsed.slots[2] = Some(PersistedEntry {
            content: secret,
            label: None,
            locked: false,
            manual_override: false,
            created_at_ms: 300,
        });
        let tampered = serde_json::to_string(&parsed).unwrap();

        let mut dst = test_store();
        dst.store_slot(0, "KEEP LOCKED".to_string(), 100).unwrap();
        dst.toggle_lock_slot(0).unwrap();
        let count = dst.import_non_secret_json(&tampered).unwrap();
        assert!(count >= 1);
        assert_eq!(
            dst.snapshot().slots[0].as_ref().unwrap().preview,
            "KEEP LOCKED"
        );
        assert!(dst.snapshot().slots[1].is_none());
        assert!(dst.snapshot().slots[2].is_none());
        assert_eq!(dst.snapshot().secret_count, 0);
        assert!(dst
            .snapshot()
            .history
            .iter()
            .any(|h| h.preview == "docker ps"));
    }

    #[test]
    fn surfaces_persistence_error_and_expiry_during_preview() {
        let mut store = test_store();
        store.set_persistence_error(Some("disk full".to_string()));
        assert_eq!(
            store.snapshot().last_persistence_error.as_deref(),
            Some("disk full")
        );
        store.set_persistence_error(None);
        assert_eq!(store.snapshot().last_persistence_error, None);

        let secret = fake_stripe_key();
        store.store_slot(0, secret, 1000).unwrap();
        let preview = store.preview_slot_transform(0, TransformMode::Raw).unwrap();
        assert!(preview.redacted);

        let report = store.expire_due(1000 + 300_000);
        assert_eq!(report.burned_slots, 1);
        assert!(store.preview_slot_transform(0, TransformMode::Raw).is_err());
        assert!(store.prepare_paste_slot(0, TransformMode::Raw).is_err());
    }

    #[test]
    fn concurrent_store_access_remains_consistent() {
        use std::sync::{Arc, Mutex};
        use std::thread;

        let shared = Arc::new(Mutex::new(test_store()));
        let mut handles = Vec::new();
        for t in 0..4 {
            let s = Arc::clone(&shared);
            handles.push(thread::spawn(move || {
                for i in 0..25 {
                    let mut g = s.lock().unwrap();
                    let _ = g.record_history(format!("thread-{t}-item-{i}"), 1000 + i);
                    if i % 5 == 0 {
                        let _ = g.store_slot(t % SLOT_COUNT, fake_stripe_key(), 1000 + i);
                    }
                    if i % 7 == 0 {
                        let _ = g.burn_all_secrets();
                    }
                    let _ = g.snapshot();
                }
            }));
        }
        for h in handles {
            h.join().unwrap();
        }
        let guard = shared.lock().unwrap();
        assert!(guard.snapshot().history.len() <= MAX_HISTORY_LEN);
    }
}
