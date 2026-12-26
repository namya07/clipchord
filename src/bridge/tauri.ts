import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ClipChordBridge, HudModeEvent } from "../bridge";
import type {
  DeckSnapshot,
  PasteOutcome,
  ToastEventPayload,
  TransformMeta,
  TransformResult,
} from "../types";

export function createTauriBridge(): ClipChordBridge {
  return {
    getSnapshot: () => invoke<DeckSnapshot>("get_deck_snapshot"),
    getTransforms: () => invoke<TransformMeta[]>("get_transforms"),
    refreshStagedClipboard: () => invoke<DeckSnapshot>("refresh_staged_clipboard"),
    commitStagedToSlot: (captureId, slotIndex) =>
      invoke<DeckSnapshot>("commit_staged_to_slot", { captureId, slotIndex }),
    commitStagedToQueue: (captureId) =>
      invoke<DeckSnapshot>("commit_staged_to_queue", { captureId }),
    storeSlot: (slotIndex, content) => invoke<DeckSnapshot>("store_slot", { slotIndex, content }),
    setSlotLabel: (slotIndex, label) =>
      invoke<DeckSnapshot>("set_slot_label", { slotIndex, label }),
    pasteSlot: (slotIndex, transform) =>
      invoke<PasteOutcome>("paste_slot", { slotIndex, transform }),
    copySlotTransformed: (slotIndex, transform) =>
      invoke<PasteOutcome>("copy_slot_transformed", { slotIndex, transform }),
    popZipper: (transform) => invoke<PasteOutcome>("pop_zipper", { transform }),
    previewSlotTransform: (slotIndex, transform) =>
      invoke<TransformResult>("preview_slot_transform", { slotIndex, transform }),
    toggleLockSlot: (slotIndex) => invoke<DeckSnapshot>("toggle_lock_slot", { slotIndex }),
    toggleSecretOverride: (slotIndex) =>
      invoke<DeckSnapshot>("toggle_secret_override", { slotIndex }),
    clearSlot: (slotIndex) => invoke<DeckSnapshot>("clear_slot", { slotIndex }),
    clearZipper: () => invoke<DeckSnapshot>("clear_zipper"),
    burnAllSecrets: () => invoke<DeckSnapshot>("burn_all_secrets"),
    pasteHistoryItem: (id, transform) =>
      invoke<PasteOutcome>("paste_history_item", { id, transform }),
    pinHistoryToSlot: (id, slotIndex) =>
      invoke<DeckSnapshot>("pin_history_to_slot", { id, slotIndex }),
    deleteHistoryItem: (id) => invoke<DeckSnapshot>("delete_history_item", { id }),
    clearHistory: () => invoke<DeckSnapshot>("clear_history"),
    retryPersistDeck: () => invoke<DeckSnapshot>("retry_persist_deck"),
    refreshPasteCapability: () => invoke<DeckSnapshot>("refresh_paste_capability"),
    exportDeckJson: () => invoke<string>("export_deck_json"),
    importDeckJson: (json) => invoke<DeckSnapshot>("import_deck_json", { json }),
    updateSettings: (settings) => invoke<DeckSnapshot>("update_settings", { settings }),
    setWindowMode: (mode) => invoke<void>("set_window_mode", { mode }),
    collapseIsland: () => invoke<void>("collapse_island"),
    hideHud: () => invoke<void>("hide_hud"),
    onHudMode: (cb) => listen<HudModeEvent>("clipchord://hud-mode", (e) => cb(e.payload)),
    onDeckUpdated: (cb) => listen<DeckSnapshot>("clipchord://deck-updated", (e) => cb(e.payload)),
    onToast: (cb) => listen<ToastEventPayload>("clipchord://toast", (e) => cb(e.payload)),
  };
}
