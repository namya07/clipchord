import type { UnlistenFn } from "@tauri-apps/api/event";
import { createBrowserBridge } from "./bridge/browser";
import { createTauriBridge } from "./bridge/tauri";
import type {
  AppSettings,
  DeckSnapshot,
  PasteOutcome,
  ToastEventPayload,
  TransformMeta,
  TransformMode,
  TransformResult,
} from "./types";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type HudModeEvent = "compact" | "expanded" | "settings";

export interface ClipChordBridge {
  getSnapshot(): Promise<DeckSnapshot>;
  getTransforms(): Promise<TransformMeta[]>;
  refreshStagedClipboard(): Promise<DeckSnapshot>;
  commitStagedToSlot(captureId: number, slotIndex: number): Promise<DeckSnapshot>;
  commitStagedToQueue(captureId: number): Promise<DeckSnapshot>;
  storeSlot(slotIndex: number, content: string): Promise<DeckSnapshot>;
  setSlotLabel(slotIndex: number, label: string | null): Promise<DeckSnapshot>;
  pasteSlot(slotIndex: number, transform: TransformMode): Promise<PasteOutcome>;
  copySlotTransformed(slotIndex: number, transform: TransformMode): Promise<PasteOutcome>;
  popZipper(transform: TransformMode): Promise<PasteOutcome>;
  previewSlotTransform(slotIndex: number, transform: TransformMode): Promise<TransformResult>;
  toggleLockSlot(slotIndex: number): Promise<DeckSnapshot>;
  toggleSecretOverride(slotIndex: number): Promise<DeckSnapshot>;
  clearSlot(slotIndex: number): Promise<DeckSnapshot>;
  clearZipper(): Promise<DeckSnapshot>;
  burnAllSecrets(): Promise<DeckSnapshot>;
  pasteHistoryItem(id: number, transform: TransformMode): Promise<PasteOutcome>;
  pinHistoryToSlot(id: number, slotIndex: number): Promise<DeckSnapshot>;
  deleteHistoryItem(id: number): Promise<DeckSnapshot>;
  clearHistory(): Promise<DeckSnapshot>;
  retryPersistDeck(): Promise<DeckSnapshot>;
  refreshPasteCapability(): Promise<DeckSnapshot>;
  exportDeckJson(): Promise<string>;
  importDeckJson(json: string): Promise<DeckSnapshot>;
  updateSettings(settings: AppSettings): Promise<DeckSnapshot>;
  setWindowMode(mode: "compact" | "toast" | "expanded"): Promise<void>;
  collapseIsland(): Promise<void>;
  hideHud(): Promise<void>;
  /** Preview-only helpers for the browser sandbox. */
  stageDemoClipboard?(text: string): Promise<DeckSnapshot>;
  enqueueDemoItems?(items: string[]): Promise<DeckSnapshot>;
  onHudMode(cb: (mode: HudModeEvent) => void): Promise<UnlistenFn>;
  onDeckUpdated(cb: (snapshot: DeckSnapshot) => void): Promise<UnlistenFn>;
  onToast(cb: (payload: ToastEventPayload) => void): Promise<UnlistenFn>;
}

export function createBridge(): ClipChordBridge {
  return isTauriRuntime() ? createTauriBridge() : createBrowserBridge();
}
