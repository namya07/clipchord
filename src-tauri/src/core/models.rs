use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

pub const SLOT_COUNT: usize = 9;
pub const MAX_QUEUE_LEN: usize = 50;
pub const MAX_HISTORY_LEN: usize = 40;
pub const MAX_LABEL_CHARS: usize = 20;
pub const MAX_PAYLOAD_BYTES: usize = 512 * 1024;
pub const MAX_PREVIEW_CHARS: usize = 240;
pub const MIN_SECRET_TTL_SECONDS: u64 = 30;
pub const MAX_SECRET_TTL_SECONDS: u64 = 3600;
pub const DEFAULT_SECRET_TTL_SECONDS: u64 = 300;
pub const MIN_PASTE_DELAY_MS: u64 = 20;
pub const MAX_PASTE_DELAY_MS: u64 = 500;
pub const DEFAULT_PASTE_DELAY_MS: u64 = 90;

#[cfg(target_os = "macos")]
pub const DEFAULT_TOGGLE_CHORD: &str = "Super+Alt+V";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_TOGGLE_CHORD: &str = "Ctrl+Alt+V";

#[cfg(target_os = "macos")]
pub const DEFAULT_POP_CHORD: &str = "Super+Alt+Q";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_POP_CHORD: &str = "Ctrl+Alt+Q";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ContentKind {
    Secret,
    Json,
    Url,
    Email,
    Cmd,
    Code,
    Text,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum TransformMode {
    #[default]
    #[serde(rename = "RAW")]
    Raw,
    #[serde(rename = "TS")]
    Ts,
    #[serde(rename = "ENV")]
    Env,
    #[serde(rename = "1-LINE")]
    OneLine,
    #[serde(rename = "CASE")]
    Case,
    #[serde(rename = "FMT")]
    Fmt,
    #[serde(rename = "ZOD")]
    Zod,
    #[serde(rename = "YAML")]
    Yaml,
    #[serde(rename = "B64")]
    B64,
    #[serde(rename = "URL")]
    Url,
}

impl TransformMode {
    pub fn as_label(self) -> &'static str {
        match self {
            Self::Raw => "RAW",
            Self::Ts => "TS",
            Self::Env => "ENV",
            Self::OneLine => "1-LINE",
            Self::Case => "CASE",
            Self::Fmt => "FMT",
            Self::Zod => "ZOD",
            Self::Yaml => "YAML",
            Self::B64 => "B64",
            Self::Url => "URL",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformMeta {
    pub mode: TransformMode,
    pub label: String,
    pub description: String,
    pub primary: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    #[default]
    Dark,
    Light,
}

fn default_watch_clipboard() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub toggle_chord: String,
    pub pop_chord: String,
    pub secret_ttl_seconds: u64,
    pub paste_delay_ms: u64,
    pub auto_paste: bool,
    pub theme: ThemeMode,
    #[serde(default)]
    pub strict_secret_mask: bool,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default = "default_watch_clipboard")]
    pub watch_clipboard: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            toggle_chord: DEFAULT_TOGGLE_CHORD.to_string(),
            pop_chord: DEFAULT_POP_CHORD.to_string(),
            secret_ttl_seconds: DEFAULT_SECRET_TTL_SECONDS,
            paste_delay_ms: DEFAULT_PASTE_DELAY_MS,
            auto_paste: true,
            theme: ThemeMode::Dark,
            strict_secret_mask: false,
            reduced_motion: false,
            watch_clipboard: true,
        }
    }
}

impl AppSettings {
    /// Clamp numeric bounds and restore defaults for blank hotkey strings.
    pub fn sanitized(mut self) -> Self {
        self.secret_ttl_seconds = self
            .secret_ttl_seconds
            .clamp(MIN_SECRET_TTL_SECONDS, MAX_SECRET_TTL_SECONDS);
        self.paste_delay_ms = self
            .paste_delay_ms
            .clamp(MIN_PASTE_DELAY_MS, MAX_PASTE_DELAY_MS);
        if self.toggle_chord.trim().is_empty() {
            self.toggle_chord = DEFAULT_TOGGLE_CHORD.to_string();
        } else {
            self.toggle_chord = self.toggle_chord.trim().to_string();
        }
        if self.pop_chord.trim().is_empty() {
            self.pop_chord = DEFAULT_POP_CHORD.to_string();
        } else {
            self.pop_chord = self.pop_chord.trim().to_string();
        }
        self
    }
}

/// Internal RAM entry holding sensitive text inside `Zeroizing<String>`.
///
/// Automatically zeroizes content bytes on drop, burn, overwrite, or clear.
#[derive(Debug)]
pub struct ClipEntry {
    pub id: u64,
    pub content: Zeroizing<String>,
    pub label: Option<String>,
    pub kind: ContentKind,
    pub is_secret: bool,
    pub secret_type: Option<String>,
    pub manual_override: bool,
    pub locked: bool,
    pub created_at_ms: u64,
    pub expires_at_ms: Option<u64>,
    pub ttl_seconds: Option<u64>,
}

/// Ephemeral snapshot taken atomically from the OS clipboard when staging.
#[derive(Debug)]
pub struct StagedCapture {
    pub capture_id: u64,
    pub content: Option<Zeroizing<String>>,
    pub byte_len: usize,
    pub is_secret: bool,
    pub secret_type: Option<String>,
    pub kind: ContentKind,
    pub captured_at_ms: u64,
    pub empty_reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotView {
    pub index: usize,
    pub id: u64,
    pub preview: String,
    pub label: Option<String>,
    pub kind: ContentKind,
    pub locked: bool,
    pub is_secret: bool,
    pub secret_type: Option<String>,
    pub manual_override: bool,
    pub created_at_ms: u64,
    pub expires_at_ms: Option<u64>,
    pub ttl_seconds: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueItemView {
    pub id: u64,
    pub preview: String,
    pub kind: ContentKind,
    pub is_secret: bool,
    pub secret_type: Option<String>,
    pub created_at_ms: u64,
    pub expires_at_ms: Option<u64>,
    pub ttl_seconds: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedClipboardView {
    pub capture_id: u64,
    pub preview: String,
    pub byte_len: usize,
    pub is_secret: bool,
    pub secret_type: Option<String>,
    pub kind: ContentKind,
    pub captured_at_ms: u64,
    pub empty_reason: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PasteMode {
    AutoPaste,
    CopyOnly,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteCapability {
    pub mode: PasteMode,
    pub platform: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutBindingStatus {
    pub id: String,
    pub chord: String,
    pub registered: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckSnapshot {
    pub slots: Vec<Option<SlotView>>,
    pub queue: Vec<QueueItemView>,
    pub history: Vec<QueueItemView>,
    pub staged: Option<StagedClipboardView>,
    pub settings: AppSettings,
    pub paste_capability: PasteCapability,
    pub shortcuts: Vec<ShortcutBindingStatus>,
    pub secret_count: usize,
    pub next_expiry_ms: Option<u64>,
    #[serde(default)]
    pub last_persistence_error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformResult {
    pub mode: TransformMode,
    pub output: String,
    pub applied: bool,
    pub redacted: bool,
    pub fallback_reason: Option<String>,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PasteDelivery {
    AutoPasted,
    CopiedOnly,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteOutcome {
    pub delivery: PasteDelivery,
    pub fallback_reason: Option<String>,
    pub transform_used: TransformMode,
    pub transform_fallback: Option<String>,
    pub snapshot: DeckSnapshot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ToastKind {
    Paste,
    Stash,
    Zipper,
    Burn,
    Warn,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToastEventPayload {
    pub kind: ToastKind,
    pub title: String,
    pub detail: Option<String>,
}

/// Persisted representation of a non-secret entry written to `deck.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedEntry {
    pub content: String,
    #[serde(default)]
    pub label: Option<String>,
    pub locked: bool,
    pub manual_override: bool,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedDeck {
    pub schema_version: u32,
    pub slots: Vec<Option<PersistedEntry>>,
    pub queue: Vec<PersistedEntry>,
    #[serde(default)]
    pub history: Vec<PersistedEntry>,
}

impl Default for PersistedDeck {
    fn default() -> Self {
        Self {
            schema_version: 2,
            slots: vec![None; SLOT_COUNT],
            queue: Vec::new(),
            history: Vec::new(),
        }
    }
}
