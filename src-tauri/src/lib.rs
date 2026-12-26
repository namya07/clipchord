pub mod core;
pub mod platform;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WindowEvent};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Notify;

use core::models::{
    AppSettings, DeckSnapshot, PasteDelivery, PasteMode, PasteOutcome, ShortcutBindingStatus,
    ToastEventPayload, ToastKind, TransformMeta, TransformMode, TransformResult, MAX_PAYLOAD_BYTES,
};
use core::persistence;
use core::secrets::sha256_bytes;
use core::store::{now_epoch_ms, DeckStore};
use core::transforms::transform_registry;
use platform::paste::{detect_paste_capability, inject_paste_keystroke};

const EVENT_HUD_MODE: &str = "clipchord://hud-mode";
const EVENT_DECK_UPDATED: &str = "clipchord://deck-updated";
const EVENT_TOAST: &str = "clipchord://toast";

const BLUR_HIDE_DEBOUNCE: Duration = Duration::from_millis(180);
const SHOW_SETTLE_GRACE: Duration = Duration::from_millis(200);
const SECRET_CLIPBOARD_POST_PASTE_MS: u64 = 1500;
const SECRET_CLIPBOARD_COPY_ONLY_MS: u64 = 25_000;
const CLIPBOARD_POLL_INTERVAL: Duration = Duration::from_millis(650);

struct WindowTiming {
    last_shown_at: Option<Instant>,
    last_blurred_at: Option<Instant>,
    expanded: bool,
}

pub struct AppState {
    pub store: Mutex<DeckStore>,
    pub config_dir: PathBuf,
    pub expiry_notify: Arc<Notify>,
    last_clipboard_hash: Mutex<Option<[u8; 32]>>,
    timing: Mutex<WindowTiming>,
}

impl AppState {
    fn record_self_clipboard_hash(&self, text: &str) {
        let mut last = self
            .last_clipboard_hash
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        *last = Some(sha256_bytes(text));
    }

    fn persist_non_secret_deck(&self, app: &AppHandle) -> Result<(), String> {
        let persisted = {
            let guard = self.store.lock().unwrap_or_else(|e| e.into_inner());
            guard.to_persisted_deck()
        };
        match persistence::save_deck(&self.config_dir, &persisted) {
            Ok(()) => {
                let mut guard = self.store.lock().unwrap_or_else(|e| e.into_inner());
                if guard.last_persistence_error().is_some() {
                    guard.set_persistence_error(None);
                }
                Ok(())
            }
            Err(err) => {
                {
                    let mut guard = self.store.lock().unwrap_or_else(|e| e.into_inner());
                    guard.set_persistence_error(Some(err.clone()));
                }
                emit_toast(app, ToastKind::Warn, "Save failed", Some(err.clone()));
                Err(err)
            }
        }
    }

    fn persist_settings(&self, settings: &AppSettings) -> Result<(), String> {
        match persistence::save_settings(&self.config_dir, settings) {
            Ok(()) => {
                let mut guard = self.store.lock().unwrap_or_else(|e| e.into_inner());
                if guard.last_persistence_error().is_some() {
                    guard.set_persistence_error(None);
                }
                Ok(())
            }
            Err(err) => {
                let mut guard = self.store.lock().unwrap_or_else(|e| e.into_inner());
                guard.set_persistence_error(Some(err.clone()));
                Err(err)
            }
        }
    }
}

fn target_window_logical_size(mode: &str) -> (f64, f64) {
    match mode {
        "compact" => (344.0, 64.0),
        "toast" => (420.0, 76.0),
        _ => (640.0, 556.0),
    }
}

/// Resize the native HUD window to tightly hug the current Dynamic Island state
/// so collapsed mode never blocks desktop clicks underneath an invisible box.
fn sync_window_bounds(app: &AppHandle, mode: &str) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (logical_w, logical_h) = target_window_logical_size(mode);
    let _ = window.set_size(LogicalSize::new(logical_w, logical_h));

    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());

    if let Some(m) = monitor {
        let mon_pos = m.position();
        let mon_size = m.size();
        let scale = m.scale_factor();
        let target_phys_w = (logical_w * scale).round() as i32;
        let top_offset = (10.0 * scale).round() as i32;
        let x = mon_pos.x + ((mon_size.width as i32 - target_phys_w) / 2);
        let y = mon_pos.y + top_offset;
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

fn emit_deck(app: &AppHandle, state: &AppState) -> DeckSnapshot {
    let snap = {
        let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.snapshot()
    };
    let _ = app.emit(EVENT_DECK_UPDATED, &snap);
    snap
}

fn emit_toast(app: &AppHandle, kind: ToastKind, title: impl Into<String>, detail: Option<String>) {
    let payload = ToastEventPayload {
        kind,
        title: title.into(),
        detail,
    };
    let _ = app.emit(EVENT_TOAST, payload);
}

fn show_hud_mode(app: &AppHandle, state: &AppState, mode: &str, refresh_clipboard: bool) {
    if refresh_clipboard {
        let raw = app.clipboard().read_text().map_err(|e| e.to_string());
        if let Ok(ref txt) = raw {
            if !txt.trim().is_empty() && txt.len() <= MAX_PAYLOAD_BYTES {
                state.record_self_clipboard_hash(txt);
            }
        }
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.stage_clipboard(raw, now_epoch_ms());
    }

    if let Some(window) = app.get_webview_window("main") {
        sync_window_bounds(app, mode);
        let _ = window.show();
        let _ = window.set_focus();
    }

    {
        let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
        timing.last_shown_at = Some(Instant::now());
        timing.expanded = !matches!(mode, "compact" | "toast");
    }

    let _ = emit_deck(app, state);
    let _ = app.emit(EVENT_HUD_MODE, mode);
}

fn toggle_hud_from_trigger(app: &AppHandle, state: &AppState, ignore_recent_blur: bool) {
    let should_collapse = {
        let timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
        if ignore_recent_blur {
            if let Some(blurred) = timing.last_blurred_at {
                if blurred.elapsed() < BLUR_HIDE_DEBOUNCE {
                    return;
                }
            }
        }
        timing.expanded
    };

    if should_collapse {
        {
            let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
            timing.expanded = false;
        }
        sync_window_bounds(app, "compact");
        let _ = app.emit(EVENT_HUD_MODE, "compact");
    } else {
        show_hud_mode(app, state, "expanded", true);
    }
}

fn clear_clipboard_if_matches(app: &AppHandle, state: &AppState, hashes: &[[u8; 32]]) {
    if hashes.is_empty() {
        return;
    }
    let Ok(current) = app.clipboard().read_text() else {
        return;
    };
    let current_hash = sha256_bytes(&current);
    if hashes.iter().any(|h| h == &current_hash) {
        state.record_self_clipboard_hash("");
        let _ = app.clipboard().write_text(String::new());
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        if guard.last_secret_clipboard_hash() == Some(current_hash) {
            guard.clear_secret_clipboard_hash();
        }
    }
}

fn schedule_secret_clipboard_wipe(app: AppHandle, expected_hash: [u8; 32], delay_ms: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        let state = app.state::<AppState>();
        clear_clipboard_if_matches(&app, state.inner(), &[expected_hash]);
    });
}

fn register_shortcuts(
    app: &AppHandle,
    toggle_chord: &str,
    pop_chord: &str,
) -> Vec<ShortcutBindingStatus> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    let mut statuses = Vec::with_capacity(2);

    let toggle_result = gs.on_shortcut(toggle_chord, |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let state = app_handle.state::<AppState>();
            toggle_hud_from_trigger(app_handle, state.inner(), false);
        }
    });
    statuses.push(ShortcutBindingStatus {
        id: "toggle".to_string(),
        chord: toggle_chord.to_string(),
        registered: toggle_result.is_ok(),
        error: toggle_result.err().map(|e| e.to_string()),
    });

    let pop_result = gs.on_shortcut(pop_chord, |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let cloned = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                let state = cloned.state::<AppState>();
                match execute_pop_zipper(&cloned, state.inner(), TransformMode::Raw, false).await {
                    Ok(outcome) => {
                        let detail = outcome.fallback_reason.clone().or_else(|| {
                            Some(format!("{} left in queue", outcome.snapshot.queue.len()))
                        });
                        emit_toast(&cloned, ToastKind::Zipper, "Zipper popped", detail);
                    }
                    Err(msg) => {
                        emit_toast(&cloned, ToastKind::Warn, "Zipper empty", Some(msg));
                    }
                }
            });
        }
    });
    statuses.push(ShortcutBindingStatus {
        id: "pop".to_string(),
        chord: pop_chord.to_string(),
        registered: pop_result.is_ok(),
        error: pop_result.err().map(|e| e.to_string()),
    });

    statuses
}

async fn finish_paste_delivery(
    app: &AppHandle,
    state: &AppState,
    prepared: core::store::PreparedPaste,
    hide_before_paste: bool,
) -> Result<PasteOutcome, String> {
    state.record_self_clipboard_hash(prepared.text.as_str());
    app.clipboard()
        .write_text(prepared.text.as_str())
        .map_err(|e| format!("Failed to write clipboard: {e}"))?;

    let (wants_auto_paste, cap_mode, cap_reason, delay_ms) = {
        let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        let cap = guard.snapshot().paste_capability;
        (
            guard.settings().auto_paste,
            cap.mode,
            cap.reason,
            guard.settings().paste_delay_ms,
        )
    };

    if hide_before_paste {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
        }
        let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
        timing.expanded = false;
    }

    let (delivery, fallback_reason) = if wants_auto_paste && cap_mode == PasteMode::AutoPaste {
        match inject_paste_keystroke(delay_ms).await {
            Ok(()) => (PasteDelivery::AutoPasted, None),
            Err(err) => (PasteDelivery::CopiedOnly, Some(err)),
        }
    } else {
        (
            PasteDelivery::CopiedOnly,
            if wants_auto_paste {
                cap_reason
            } else {
                Some("Auto-Paste disabled in settings (copied to clipboard).".to_string())
            },
        )
    };

    if let (true, Some(hash)) = (prepared.is_secret, prepared.secret_hash) {
        let wipe_after = if delivery == PasteDelivery::AutoPasted {
            SECRET_CLIPBOARD_POST_PASTE_MS
        } else {
            SECRET_CLIPBOARD_COPY_ONLY_MS
        };
        schedule_secret_clipboard_wipe(app.clone(), hash, wipe_after);
    }

    if hide_before_paste {
        if let Some(window) = app.get_webview_window("main") {
            sync_window_bounds(app, "compact");
            let _ = window.show();
        }
        let _ = app.emit(EVENT_HUD_MODE, "compact");
    }

    let snapshot = emit_deck(app, state);
    Ok(PasteOutcome {
        delivery,
        fallback_reason,
        transform_used: prepared.transform_used,
        transform_fallback: prepared.transform_fallback,
        snapshot,
    })
}

async fn execute_pop_zipper(
    app: &AppHandle,
    state: &AppState,
    transform: TransformMode,
    hide_before_paste: bool,
) -> Result<PasteOutcome, String> {
    let prepared = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.prepare_pop_zipper(transform)?
    };
    let _ = state.persist_non_secret_deck(app);
    state.expiry_notify.notify_one();
    finish_paste_delivery(app, state, prepared, hide_before_paste).await
}

fn spawn_expiry_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let (next_expiry, notify) = {
                let state = app.state::<AppState>();
                let notify = state.expiry_notify.clone();
                let next = {
                    let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
                    guard.next_expiry_ms()
                };
                (next, notify)
            };

            match next_expiry {
                None => {
                    notify.notified().await;
                }
                Some(deadline_ms) => {
                    let now = now_epoch_ms();
                    if deadline_ms <= now {
                        let report = {
                            let state = app.state::<AppState>();
                            let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
                            guard.expire_due(now)
                        };
                        if report.total() > 0 {
                            let state = app.state::<AppState>();
                            clear_clipboard_if_matches(
                                &app,
                                state.inner(),
                                &report.should_clear_clipboard_hashes,
                            );
                            let _ = state.persist_non_secret_deck(&app);
                            emit_deck(&app, state.inner());
                            emit_toast(
                                &app,
                                ToastKind::Burn,
                                format!("Burned {} secret(s)", report.total()),
                                Some("Zeroized from RAM & clipboard".to_string()),
                            );
                        }
                    } else {
                        let wait = Duration::from_millis(deadline_ms - now);
                        let _ = tokio::time::timeout(wait, notify.notified()).await;
                    }
                }
            }
        }
    });
}

/// Low-overhead background clipboard observer that automatically stages copies,
/// updates History, and arms the Secret Auto-Burn countdown without capturing
/// ClipChord's own paste or wipe writes.
fn spawn_clipboard_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(CLIPBOARD_POLL_INTERVAL).await;
            let watch_enabled = {
                let state = app.state::<AppState>();
                let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
                guard.settings().watch_clipboard
            };
            if !watch_enabled {
                continue;
            }
            let Ok(raw) = app.clipboard().read_text() else {
                continue;
            };
            if raw.trim().is_empty() || raw.len() > MAX_PAYLOAD_BYTES {
                continue;
            }
            let hash = sha256_bytes(&raw);
            let state = app.state::<AppState>();
            {
                let mut last = state
                    .last_clipboard_hash
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                if *last == Some(hash) {
                    continue;
                }
                *last = Some(hash);
            }
            let is_secret = {
                let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
                let view = guard.stage_clipboard(Ok(raw), now_epoch_ms());
                view.is_secret
            };
            if is_secret {
                state.expiry_notify.notify_one();
            } else {
                let _ = state.persist_non_secret_deck(&app);
            }
            let _ = emit_deck(&app, state.inner());
        }
    });
}

fn setup_tray(app: &AppHandle) -> Result<(), tauri::Error> {
    let open_item = MenuItem::with_id(app, "open", "Open ClipChord Island", true, None::<&str>)?;
    let stash_item = MenuItem::with_id(app, "stash", "Stash Clipboard", true, None::<&str>)?;
    let pop_item = MenuItem::with_id(app, "pop", "Pop Zipper Queue", true, None::<&str>)?;
    let burn_item = MenuItem::with_id(app, "burn", "Burn All Secrets", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit ClipChord", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open_item,
            &stash_item,
            &pop_item,
            &burn_item,
            &settings_item,
            &sep,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("ClipChord — Developer Clipboard Island")
        .on_menu_event(|app_handle, event| {
            let state = app_handle.state::<AppState>();
            match event.id.as_ref() {
                "open" | "stash" => show_hud_mode(app_handle, state.inner(), "expanded", true),
                "settings" => show_hud_mode(app_handle, state.inner(), "settings", false),
                "burn" => {
                    let report = {
                        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
                        guard.burn_all_secrets()
                    };
                    clear_clipboard_if_matches(
                        app_handle,
                        state.inner(),
                        &report.should_clear_clipboard_hashes,
                    );
                    state.expiry_notify.notify_one();
                    emit_deck(app_handle, state.inner());
                    emit_toast(
                        app_handle,
                        ToastKind::Burn,
                        if report.total() > 0 {
                            format!("Burned {} secret(s)", report.total())
                        } else {
                            "No active secrets".to_string()
                        },
                        Some("Cleared from slots, queue, history & matching clipboard".to_string()),
                    );
                }
                "pop" => {
                    let cloned = app_handle.clone();
                    tauri::async_runtime::spawn(async move {
                        let state = cloned.state::<AppState>();
                        match execute_pop_zipper(&cloned, state.inner(), TransformMode::Raw, false)
                            .await
                        {
                            Ok(_) => emit_toast(&cloned, ToastKind::Zipper, "Zipper popped", None),
                            Err(msg) => {
                                emit_toast(&cloned, ToastKind::Warn, "Zipper empty", Some(msg))
                            }
                        }
                    });
                }
                "quit" => app_handle.exit(0),
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app_handle = tray.app_handle();
                let state = app_handle.state::<AppState>();
                toggle_hud_from_trigger(app_handle, state.inner(), true);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _tray = builder.build(app)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// IPC Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_deck_snapshot(state: State<'_, AppState>) -> DeckSnapshot {
    let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
    guard.snapshot()
}

#[tauri::command]
fn refresh_staged_clipboard(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<DeckSnapshot, String> {
    let raw = app.clipboard().read_text().map_err(|e| e.to_string());
    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.stage_clipboard(raw, now_epoch_ms());
    }
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn commit_staged_to_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    capture_id: u64,
    slot_index: usize,
) -> Result<DeckSnapshot, String> {
    let is_secret = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.commit_staged_to_slot(capture_id, slot_index, now_epoch_ms())?
    };
    if is_secret {
        state.expiry_notify.notify_one();
    } else {
        let _ = state.persist_non_secret_deck(&app);
    }
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn commit_staged_to_queue(
    app: AppHandle,
    state: State<'_, AppState>,
    capture_id: u64,
) -> Result<DeckSnapshot, String> {
    let is_secret = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.commit_staged_to_queue(capture_id, now_epoch_ms())?
    };
    if is_secret {
        state.expiry_notify.notify_one();
    } else {
        let _ = state.persist_non_secret_deck(&app);
    }
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn store_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
    content: String,
) -> Result<DeckSnapshot, String> {
    let is_secret = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.store_slot(slot_index, content, now_epoch_ms())?
    };
    if is_secret {
        state.expiry_notify.notify_one();
    } else {
        let _ = state.persist_non_secret_deck(&app);
    }
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
async fn paste_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
    transform: TransformMode,
) -> Result<PasteOutcome, String> {
    let prepared = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.prepare_paste_slot(slot_index, transform)?
    };
    finish_paste_delivery(&app, state.inner(), prepared, true).await
}

#[tauri::command]
async fn pop_zipper(
    app: AppHandle,
    state: State<'_, AppState>,
    transform: TransformMode,
) -> Result<PasteOutcome, String> {
    execute_pop_zipper(&app, state.inner(), transform, true).await
}

#[tauri::command]
fn preview_slot_transform(
    state: State<'_, AppState>,
    slot_index: usize,
    transform: TransformMode,
) -> Result<TransformResult, String> {
    let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
    guard.preview_slot_transform(slot_index, transform)
}

#[tauri::command]
fn toggle_lock_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
) -> Result<DeckSnapshot, String> {
    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.toggle_lock_slot(slot_index)?;
    }
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn toggle_secret_override(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
) -> Result<DeckSnapshot, String> {
    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.toggle_secret_override(slot_index, now_epoch_ms())?;
    }
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn clear_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
) -> Result<DeckSnapshot, String> {
    let maybe_hash = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.clear_slot(slot_index)?
    };
    if let Some(hash) = maybe_hash {
        clear_clipboard_if_matches(&app, state.inner(), &[hash]);
    }
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn clear_zipper(app: AppHandle, state: State<'_, AppState>) -> Result<DeckSnapshot, String> {
    let hashes = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.clear_zipper()
    };
    clear_clipboard_if_matches(&app, state.inner(), &hashes);
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn get_transforms() -> Vec<TransformMeta> {
    transform_registry()
}

#[tauri::command]
fn set_slot_label(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
    label: Option<String>,
) -> Result<DeckSnapshot, String> {
    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.set_slot_label(slot_index, label)?;
    }
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn burn_all_secrets(app: AppHandle, state: State<'_, AppState>) -> Result<DeckSnapshot, String> {
    let report = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.burn_all_secrets()
    };
    clear_clipboard_if_matches(&app, state.inner(), &report.should_clear_clipboard_hashes);
    state.expiry_notify.notify_one();
    let snap = emit_deck(&app, state.inner());
    emit_toast(
        &app,
        ToastKind::Burn,
        if report.total() > 0 {
            format!("Burned {} secret(s)", report.total())
        } else {
            "No active secrets".to_string()
        },
        Some("Cleared from slots, queue, history & matching clipboard".to_string()),
    );
    Ok(snap)
}

#[tauri::command]
async fn paste_history_item(
    app: AppHandle,
    state: State<'_, AppState>,
    id: u64,
    transform: TransformMode,
) -> Result<PasteOutcome, String> {
    let prepared = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.prepare_paste_history(id, transform)?
    };
    finish_paste_delivery(&app, state.inner(), prepared, true).await
}

#[tauri::command]
fn pin_history_to_slot(
    app: AppHandle,
    state: State<'_, AppState>,
    id: u64,
    slot_index: usize,
) -> Result<DeckSnapshot, String> {
    let is_secret = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.pin_history_to_slot(id, slot_index, now_epoch_ms())?
    };
    if is_secret {
        state.expiry_notify.notify_one();
    } else {
        let _ = state.persist_non_secret_deck(&app);
    }
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn delete_history_item(
    app: AppHandle,
    state: State<'_, AppState>,
    id: u64,
) -> Result<DeckSnapshot, String> {
    let maybe_hash = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.delete_history_item(id)
    };
    if let Some(hash) = maybe_hash {
        clear_clipboard_if_matches(&app, state.inner(), &[hash]);
    }
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn clear_history(app: AppHandle, state: State<'_, AppState>) -> Result<DeckSnapshot, String> {
    let hashes = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.clear_history()
    };
    clear_clipboard_if_matches(&app, state.inner(), &hashes);
    state.expiry_notify.notify_one();
    let _ = state.persist_non_secret_deck(&app);
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn retry_persist_deck(app: AppHandle, state: State<'_, AppState>) -> Result<DeckSnapshot, String> {
    let res = state.persist_non_secret_deck(&app);
    let snap = emit_deck(&app, state.inner());
    match res {
        Ok(()) => {
            emit_toast(
                &app,
                ToastKind::Stash,
                "Deck saved",
                Some("Persisted non-secret items to disk".to_string()),
            );
            Ok(snap)
        }
        Err(err) => Err(err),
    }
}

#[tauri::command]
fn refresh_paste_capability(app: AppHandle, state: State<'_, AppState>) -> DeckSnapshot {
    let capability = detect_paste_capability();
    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.set_paste_capability(capability);
    }
    emit_deck(&app, state.inner())
}

#[tauri::command]
fn export_deck_json(state: State<'_, AppState>) -> Result<String, String> {
    let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
    guard.export_non_secret_json()
}

#[tauri::command]
fn import_deck_json(
    app: AppHandle,
    state: State<'_, AppState>,
    json: String,
) -> Result<DeckSnapshot, String> {
    let imported = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.import_non_secret_json(&json)?
    };
    let _ = state.persist_non_secret_deck(&app);
    let snap = emit_deck(&app, state.inner());
    emit_toast(
        &app,
        ToastKind::Stash,
        format!("Imported {imported} item(s)"),
        Some("Secrets & locked slots were skipped".to_string()),
    );
    Ok(snap)
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<DeckSnapshot, String> {
    let sanitized = settings.sanitized();
    let prev = {
        let guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.settings().clone()
    };

    let shortcuts_changed =
        prev.toggle_chord != sanitized.toggle_chord || prev.pop_chord != sanitized.pop_chord;
    let new_statuses = if shortcuts_changed {
        let candidate = register_shortcuts(&app, &sanitized.toggle_chord, &sanitized.pop_chord);
        if candidate.iter().any(|s| !s.registered) {
            // Atomic rollback to previous shortcuts so the user is never left stranded.
            let restored = register_shortcuts(&app, &prev.toggle_chord, &prev.pop_chord);
            let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
            guard.set_shortcuts(restored);
            let err_detail = candidate
                .into_iter()
                .filter_map(|s| s.error.map(|e| format!("{}: {e}", s.chord)))
                .collect::<Vec<_>>()
                .join("; ");
            return Err(format!(
                "Shortcut registration failed ({err_detail}). Reverted to previous bindings."
            ));
        }
        Some(candidate)
    } else {
        None
    };

    if let Err(err) = state.persist_settings(&sanitized) {
        if shortcuts_changed {
            let restored = register_shortcuts(&app, &prev.toggle_chord, &prev.pop_chord);
            let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
            guard.set_shortcuts(restored);
        }
        let _ = emit_deck(&app, state.inner());
        return Err(format!("Failed to save settings: {err}"));
    }

    {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.update_settings(sanitized);
        if let Some(statuses) = new_statuses {
            guard.set_shortcuts(statuses);
        }
    }
    Ok(emit_deck(&app, state.inner()))
}

#[tauri::command]
fn set_window_mode(app: AppHandle, state: State<'_, AppState>, mode: String) -> Result<(), String> {
    let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
    timing.expanded = !matches!(mode.as_str(), "compact" | "toast");
    drop(timing);
    sync_window_bounds(&app, &mode);
    Ok(())
}

#[tauri::command]
fn copy_slot_transformed(
    app: AppHandle,
    state: State<'_, AppState>,
    slot_index: usize,
    transform: TransformMode,
) -> Result<PasteOutcome, String> {
    let prepared = {
        let mut guard = state.store.lock().unwrap_or_else(|e| e.into_inner());
        guard.prepare_paste_slot(slot_index, transform)?
    };
    state.record_self_clipboard_hash(prepared.text.as_str());
    app.clipboard()
        .write_text(prepared.text.as_str())
        .map_err(|e| format!("Failed to write clipboard: {e}"))?;
    if let (true, Some(hash)) = (prepared.is_secret, prepared.secret_hash) {
        schedule_secret_clipboard_wipe(app.clone(), hash, SECRET_CLIPBOARD_COPY_ONLY_MS);
    }
    let snapshot = emit_deck(&app, state.inner());
    Ok(PasteOutcome {
        delivery: PasteDelivery::CopiedOnly,
        fallback_reason: None,
        transform_used: prepared.transform_used,
        transform_fallback: prepared.transform_fallback,
        snapshot,
    })
}

#[tauri::command]
fn collapse_island(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
    timing.expanded = false;
    drop(timing);
    sync_window_bounds(&app, "compact");
    let _ = app.emit(EVENT_HUD_MODE, "compact");
    Ok(())
}

#[tauri::command]
fn hide_hud(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.hide().map_err(|e| e.to_string())?;
    }
    let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
    timing.expanded = false;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let state = app.state::<AppState>();
            if args.iter().any(|a| a == "--pop") {
                let cloned = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = cloned.state::<AppState>();
                    let _ =
                        execute_pop_zipper(&cloned, state.inner(), TransformMode::Raw, false).await;
                });
            } else {
                show_hud_mode(app, state.inner(), "expanded", true);
            }
        }))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| PathBuf::from(".clipchord"));
            let settings_outcome = persistence::load_settings_with_status(&config_dir);
            let deck_outcome = persistence::load_deck_with_status(&config_dir);
            let settings = settings_outcome.value;
            let capability = detect_paste_capability();

            let mut store = DeckStore::new(settings.clone(), capability);
            store.load_persisted_deck(deck_outcome.value);
            if let Some(bak) = deck_outcome
                .recovered_backup
                .or(settings_outcome.recovered_backup)
            {
                store.set_persistence_error(Some(format!(
                    "Recovered from corrupt file (backed up to {bak})."
                )));
            }

            let shortcut_statuses =
                register_shortcuts(app.handle(), &settings.toggle_chord, &settings.pop_chord);
            store.set_shortcuts(shortcut_statuses);

            // Seed initial clipboard hash so pre-existing clipboard text is not
            // unexpectedly treated as a brand-new copy on launch.
            let initial_hash = app
                .clipboard()
                .read_text()
                .ok()
                .filter(|t| !t.trim().is_empty())
                .map(|t| sha256_bytes(&t));

            app.manage(AppState {
                store: Mutex::new(store),
                config_dir,
                expiry_notify: Arc::new(Notify::new()),
                last_clipboard_hash: Mutex::new(initial_hash),
                timing: Mutex::new(WindowTiming {
                    last_shown_at: Some(Instant::now()),
                    last_blurred_at: None,
                    expanded: false,
                }),
            });

            sync_window_bounds(app.handle(), "compact");
            let _ = setup_tray(app.handle());
            spawn_expiry_watcher(app.handle().clone());
            spawn_clipboard_watcher(app.handle().clone());

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Focused(false) = event {
                let app_handle = window.app_handle();
                let state = app_handle.state::<AppState>();
                let mut timing = state.timing.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(shown_at) = timing.last_shown_at {
                    if shown_at.elapsed() < SHOW_SETTLE_GRACE {
                        return;
                    }
                }
                if timing.expanded {
                    timing.expanded = false;
                    timing.last_blurred_at = Some(Instant::now());
                    drop(timing);
                    sync_window_bounds(app_handle, "compact");
                    let _ = app_handle.emit(EVENT_HUD_MODE, "compact");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_deck_snapshot,
            get_transforms,
            refresh_staged_clipboard,
            commit_staged_to_slot,
            commit_staged_to_queue,
            store_slot,
            set_slot_label,
            paste_slot,
            copy_slot_transformed,
            pop_zipper,
            preview_slot_transform,
            toggle_lock_slot,
            toggle_secret_override,
            clear_slot,
            clear_zipper,
            burn_all_secrets,
            paste_history_item,
            pin_history_to_slot,
            delete_history_item,
            clear_history,
            retry_persist_deck,
            refresh_paste_capability,
            export_deck_json,
            import_deck_json,
            update_settings,
            set_window_mode,
            collapse_island,
            hide_hud,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ClipChord");
}
