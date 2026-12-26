export type ContentKind = "SECRET" | "JSON" | "URL" | "EMAIL" | "CMD" | "CODE" | "TEXT";

export type TransformMode =
  "RAW" | "TS" | "ENV" | "1-LINE" | "CASE" | "FMT" | "ZOD" | "YAML" | "B64" | "URL";

export const TRANSFORM_MODES: TransformMode[] = ["RAW", "TS", "ENV", "1-LINE", "CASE"];

export const EXTENDED_TRANSFORM_MODES: TransformMode[] = ["FMT", "ZOD", "YAML", "B64", "URL"];

export const ALL_TRANSFORM_MODES: TransformMode[] = [
  ...TRANSFORM_MODES,
  ...EXTENDED_TRANSFORM_MODES,
];

export interface TransformMeta {
  mode: TransformMode;
  label: string;
  description: string;
  primary: boolean;
}

export type ThemeMode = "dark" | "light";

export type IslandState = "compact" | "toast" | "expanded" | "history" | "palette" | "settings";

export type PasteMode = "autoPaste" | "copyOnly";

export type PasteDelivery = "autoPasted" | "copiedOnly";

export type ToastKind = "paste" | "stash" | "zipper" | "burn" | "warn";

export interface AppSettings {
  toggleChord: string;
  popChord: string;
  secretTtlSeconds: number;
  pasteDelayMs: number;
  autoPaste: boolean;
  theme: ThemeMode;
  strictSecretMask: boolean;
  reducedMotion: boolean;
  watchClipboard: boolean;
}

export interface SlotView {
  index: number;
  id: number;
  preview: string;
  label: string | null;
  kind: ContentKind;
  locked: boolean;
  isSecret: boolean;
  secretType: string | null;
  manualOverride: boolean;
  createdAtMs: number;
  expiresAtMs: number | null;
  ttlSeconds: number | null;
}

export interface QueueItemView {
  id: number;
  preview: string;
  kind: ContentKind;
  isSecret: boolean;
  secretType: string | null;
  createdAtMs: number;
  expiresAtMs: number | null;
  ttlSeconds: number | null;
}

export interface StagedClipboardView {
  captureId: number;
  preview: string;
  byteLen: number;
  isSecret: boolean;
  secretType: string | null;
  kind: ContentKind;
  capturedAtMs: number;
  emptyReason: string | null;
}

export interface PasteCapability {
  mode: PasteMode;
  platform: string;
  reason: string | null;
}

export interface ShortcutBindingStatus {
  id: string;
  chord: string;
  registered: boolean;
  error: string | null;
}

export interface DeckSnapshot {
  slots: (SlotView | null)[];
  queue: QueueItemView[];
  history: QueueItemView[];
  staged: StagedClipboardView | null;
  settings: AppSettings;
  pasteCapability: PasteCapability;
  shortcuts: ShortcutBindingStatus[];
  secretCount: number;
  nextExpiryMs: number | null;
  lastPersistenceError: string | null;
}

export interface TransformResult {
  mode: TransformMode;
  output: string;
  applied: boolean;
  redacted: boolean;
  fallbackReason: string | null;
  warning: string | null;
}

export interface PasteOutcome {
  delivery: PasteDelivery;
  fallbackReason: string | null;
  transformUsed: TransformMode;
  transformFallback: string | null;
  snapshot: DeckSnapshot;
  /** Only populated in browser preview mode so the live editor sandbox displays output. */
  previewOutput?: string;
}

export interface ToastEventPayload {
  kind: ToastKind;
  title: string;
  detail: string | null;
}
