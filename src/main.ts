import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/space-grotesk/latin-400.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/space-grotesk/latin-700.css";
import "./styles.css";

import { createBridge, isTauriRuntime } from "./bridge";
import { handleAppKeydown } from "./keyboard";
import { createPlayground, type PlaygroundController } from "./playground";
import { buildPaletteItems, formatCountdown, isPanelOpen, type PaletteItem } from "./state";
import { createToastController } from "./toast";
import {
  type AppSettings,
  type ContentKind,
  type DeckSnapshot,
  EXTENDED_TRANSFORM_MODES,
  type IslandState,
  TRANSFORM_MODES,
  type TransformMeta,
  type TransformMode,
  type TransformResult,
} from "./types";
import { renderCompactLayer, renderToastLayer } from "./views/compact";
import { renderHistoryLayer, renderHistoryRowsHtml } from "./views/history";
import { renderPaletteLayer, renderPaletteRowsHtml } from "./views/palette";
import { renderSettingsLayer } from "./views/settings";
import { renderExpandedLayer } from "./views/switchboard";

const bridge = createBridge();
const inTauri = isTauriRuntime();

const islandEl = document.getElementById("island") as HTMLElement;
const inlineToastEl = document.getElementById("inline-toast");
const playgroundEl = document.getElementById("playground") as HTMLElement;

if (!inTauri) {
  document.body.classList.add("is-browser");
}

// Application State
let snapshot: DeckSnapshot | null = null;
let transformRegistry: TransformMeta[] = [];
let islandState: IslandState = "compact";
let activeTransform: TransformMode = "RAW";
let moreTransformsOpen = false;
let focusedSlot = 0;
let editingLabelSlot: number | null = null;
let stashArmed = false;
let currentPreview: TransformResult | null = null;
let burnTimerId: number | null = null;
let settingsDraft: AppSettings | null = null;
let settingsError = "";
let burningSlotIndex: number | null = null;
let previewSeq = 0;

let historyQuery = "";
let historyFilter: "ALL" | ContentKind = "ALL";
let paletteQuery = "";
let paletteCursor = 0;
let currentPaletteItems: PaletteItem[] = [];

let playground: PlaygroundController | null = null;

const toast = createToastController({
  getIslandState: () => islandState,
  setIslandState: (next) => setIslandState(next),
  inlineEl: inlineToastEl,
});

function applyAppearance(settings: AppSettings): void {
  document.documentElement.setAttribute("data-theme", settings.theme);
  document.documentElement.setAttribute("data-reduced-motion", String(settings.reducedMotion));
}

function setIslandState(next: IslandState, opts?: { resetDial?: boolean }): void {
  const wasClosed = islandState === "compact" || islandState === "toast";
  islandState = next;
  islandEl.className = `island island--${next}`;
  islandEl.dataset.state = next;
  document.body.classList.toggle("is-island-open", isPanelOpen(next));

  if (next !== "expanded") editingLabelSlot = null;
  if (!isPanelOpen(next)) toast.hideInline();
  if (inTauri) {
    const winMode = next === "compact" ? "compact" : next === "toast" ? "toast" : "expanded";
    void bridge.setWindowMode(winMode);
  }

  if (next === "expanded" && (wasClosed || opts?.resetDial)) {
    activeTransform = "RAW";
    moreTransformsOpen = false;
    stashArmed = false;
    void refreshInspector();
  }
  if (next === "settings" && snapshot) {
    settingsDraft = { ...snapshot.settings };
    settingsError = "";
  }
  if (next === "palette") {
    paletteQuery = "";
    paletteCursor = 0;
  }

  render();
  syncBurnTicker();

  if (next === "palette") {
    window.setTimeout(() => {
      islandEl.querySelector<HTMLInputElement>("#palette-input")?.focus();
    }, 60);
  } else if (next === "history") {
    window.setTimeout(() => {
      islandEl.querySelector<HTMLInputElement>("#history-search")?.focus();
    }, 60);
  }
}

function currentPaletteList(): PaletteItem[] {
  if (!snapshot) return [];
  return buildPaletteItems(snapshot, transformRegistry, activeTransform, paletteQuery, {
    burnAll: async () => {
      await handleBurnAllSecrets();
      setIslandState("expanded");
    },
    openHistory: () => setIslandState("history"),
    toggleTheme: async () => {
      await handleToggleTheme();
      setIslandState("expanded");
    },
    toggleStrictMask: async () => {
      await handleToggleStrictMask();
      setIslandState("expanded");
    },
    exportDeck: async () => {
      await handleExportDeck();
    },
    refreshStaged: async () => {
      snapshot = await bridge.refreshStagedClipboard();
      setIslandState("expanded");
    },
    clearZipper: async () => {
      snapshot = await bridge.clearZipper();
      setIslandState("expanded");
    },
    clearHistory: async () => {
      snapshot = await bridge.clearHistory();
      setIslandState("expanded");
    },
    openSettings: () => setIslandState("settings"),
    selectTransform: async (mode, isPrimary) => {
      moreTransformsOpen = !isPrimary;
      setIslandState("expanded");
      await setTransformMode(mode);
    },
    pasteSlot: (index) => handlePasteSlot(index),
    pasteHistory: (id) => handlePasteHistoryItem(id),
  });
}

async function refreshInspector(): Promise<void> {
  if (!snapshot) return;
  const slot = snapshot.slots[focusedSlot];
  if (!slot) {
    currentPreview = null;
    updateInspectorDom();
    return;
  }
  const ticket = ++previewSeq;
  try {
    const res = await bridge.previewSlotTransform(focusedSlot, activeTransform);
    if (ticket !== previewSeq) return;
    currentPreview = res;
    updateInspectorDom();
  } catch {
    if (ticket !== previewSeq) return;
    currentPreview = null;
    updateInspectorDom();
  }
}

function updateInspectorDom(): void {
  const tagEl = islandEl.querySelector<HTMLElement>("[data-inspector-tag]");
  const codeEl = islandEl.querySelector<HTMLElement>("[data-inspector-code]");
  const copyBtn = islandEl.querySelector<HTMLButtonElement>("[data-inspector-copy]");
  if (!tagEl || !codeEl || !snapshot) return;

  const allEmpty = snapshot.slots.every((s) => s === null);
  const slot = snapshot.slots[focusedSlot];
  if (!slot) {
    tagEl.className = "inspector-tag";
    tagEl.textContent = allEmpty ? "WELCOME" : `SLOT ${focusedSlot + 1}`;
    codeEl.textContent = allEmpty
      ? "Copy text anywhere (auto-captured to History & Staged), then press Shift+1–9 to pin."
      : `Empty slot — press Shift+${focusedSlot + 1} to stash staged clipboard.`;
    if (copyBtn) copyBtn.disabled = true;
    return;
  }

  if (currentPreview?.redacted) {
    tagEl.className = "inspector-tag inspector-tag--redacted";
    tagEl.textContent = `SHIELD · ${activeTransform}`;
    codeEl.textContent = currentPreview.output;
    if (copyBtn) copyBtn.disabled = false;
    return;
  }

  if (currentPreview && !currentPreview.applied) {
    tagEl.className = "inspector-tag inspector-tag--error";
    tagEl.textContent = `${activeTransform} N/A`;
    codeEl.textContent = currentPreview.fallbackReason ?? "Transform unavailable for this slot.";
    if (copyBtn) copyBtn.disabled = false;
    return;
  }

  tagEl.className = "inspector-tag";
  tagEl.textContent = `S${focusedSlot + 1} · ${activeTransform}`;
  const raw = currentPreview?.output ?? slot.preview;
  const oneLine = raw.replace(/\r?\n/g, " ").trim();
  const warn = currentPreview?.warning ? `  · ${currentPreview.warning}` : "";
  codeEl.textContent = `${oneLine}${warn}`;
  if (copyBtn) copyBtn.disabled = false;
}

function updateBurnCountdowns(): void {
  if (!snapshot) return;
  const now = Date.now();
  const pillSecret = islandEl.querySelector<HTMLElement>("[data-pill-secret] span");
  if (pillSecret && snapshot.nextExpiryMs) {
    pillSecret.textContent = formatCountdown(snapshot.nextExpiryMs - now);
  }
  for (const slot of snapshot.slots) {
    if (!slot?.isSecret || !slot.expiresAtMs || !slot.ttlSeconds) continue;
    const rem = Math.max(0, slot.expiresAtMs - now);
    const ratio = Math.min(1, rem / (slot.ttlSeconds * 1000));
    const ttlEl = islandEl.querySelector<HTMLElement>(`[data-slot-ttl="${slot.index}"]`);
    const fuseEl = islandEl.querySelector<HTMLElement>(`[data-slot-fuse="${slot.index}"]`);
    if (ttlEl) ttlEl.textContent = formatCountdown(rem);
    if (fuseEl) fuseEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }
}

function syncBurnTicker(): void {
  const needsTick = Boolean(snapshot && snapshot.secretCount > 0 && islandState !== "settings");
  if (needsTick && burnTimerId === null) {
    burnTimerId = window.setInterval(updateBurnCountdowns, 250);
  } else if (!needsTick && burnTimerId !== null) {
    window.clearInterval(burnTimerId);
    burnTimerId = null;
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function handlePasteSlot(index: number): Promise<void> {
  if (!snapshot) return;
  const slot = snapshot.slots[index];
  if (!slot) {
    if (snapshot.staged && !snapshot.staged.emptyReason) {
      await handleStashSlot(index);
    } else {
      toast.show({
        kind: "warn",
        title: `Slot ${index + 1} empty`,
        detail: "Nothing staged to stash",
      });
    }
    return;
  }
  islandEl.querySelector<HTMLElement>(`[data-slot="${index}"]`)?.classList.add("keycap--pressed");
  try {
    const outcome = await bridge.pasteSlot(index, activeTransform);
    snapshot = outcome.snapshot;
    if (outcome.previewOutput && playground) {
      playground.receivePaste(
        outcome.previewOutput,
        slot.label ? `Slot ${index + 1} (${slot.label})` : `Slot ${index + 1}`,
        outcome.transformUsed,
      );
    }
    const modeLabel = outcome.transformFallback ? "RAW fallback" : outcome.transformUsed;
    const deliveryLabel = outcome.delivery === "autoPasted" ? "Auto-pasted" : "Copied to clipboard";
    setIslandState("compact");
    toast.show({
      kind: "paste",
      title: `Slot ${index + 1} · ${modeLabel}`,
      detail: outcome.transformFallback ?? deliveryLabel,
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Paste failed", detail: String(err) });
  }
}

async function handlePasteHistoryItem(id: number): Promise<void> {
  try {
    const outcome = await bridge.pasteHistoryItem(id, activeTransform);
    snapshot = outcome.snapshot;
    if (outcome.previewOutput && playground) {
      playground.receivePaste(outcome.previewOutput, "History", outcome.transformUsed);
    }
    setIslandState("compact");
    toast.show({
      kind: "paste",
      title: `History pasted · ${outcome.transformUsed}`,
      detail: outcome.delivery === "autoPasted" ? "Auto-pasted" : "Copied to clipboard",
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Paste failed", detail: String(err) });
  }
}

async function handlePinHistoryItem(id: number): Promise<void> {
  if (!snapshot) return;
  const emptyIdx = snapshot.slots.indexOf(null);
  const target = emptyIdx >= 0 ? emptyIdx : snapshot.slots.findIndex((s) => !s?.locked);
  if (target < 0) {
    toast.show({ kind: "warn", title: "All slots locked", detail: "Unlock a slot to pin" });
    return;
  }
  try {
    snapshot = await bridge.pinHistoryToSlot(id, target);
    focusedSlot = target;
    render();
    toast.show({ kind: "stash", title: `Pinned to Slot ${target + 1}`, detail: null });
  } catch (err) {
    toast.show({ kind: "warn", title: "Pin failed", detail: String(err) });
  }
}

async function handleStashSlot(index: number): Promise<void> {
  if (!snapshot?.staged || snapshot.staged.emptyReason) {
    toast.show({ kind: "warn", title: "Nothing staged", detail: "Copy text first, then refresh" });
    return;
  }
  try {
    snapshot = await bridge.commitStagedToSlot(snapshot.staged.captureId, index);
    stashArmed = false;
    focusedSlot = index;
    await refreshInspector();
    render();
    toast.show({
      kind: "stash",
      title: `Stashed to Slot ${index + 1}`,
      detail: snapshot.slots[index]?.isSecret
        ? "Shielded in RAM only"
        : (snapshot.slots[index]?.kind ?? null),
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Stash blocked", detail: String(err) });
  }
}

async function handleEnqueueStaged(): Promise<void> {
  if (!snapshot?.staged || snapshot.staged.emptyReason) {
    toast.show({ kind: "warn", title: "Nothing staged", detail: "Clipboard has no text" });
    return;
  }
  try {
    snapshot = await bridge.commitStagedToQueue(snapshot.staged.captureId);
    render();
    syncBurnTicker();
  } catch (err) {
    toast.show({ kind: "warn", title: "Queue full", detail: String(err) });
  }
}

async function handlePopZipper(): Promise<void> {
  try {
    const outcome = await bridge.popZipper(activeTransform);
    snapshot = outcome.snapshot;
    if (outcome.previewOutput && playground) {
      playground.receivePaste(outcome.previewOutput, "Zipper #1", outcome.transformUsed);
    }
    const left = outcome.snapshot.queue.length;
    setIslandState("compact");
    toast.show({
      kind: "zipper",
      title: `Zipper popped · ${outcome.transformUsed}`,
      detail: left === 0 ? "Queue now empty" : `${left} remaining in tape`,
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Zipper empty", detail: String(err) });
  }
}

async function handleClearOrBurnSlot(index: number): Promise<void> {
  const slot = snapshot?.slots[index];
  if (!slot) return;
  const wasSecret = slot.isSecret;
  if (wasSecret && !snapshot?.settings.reducedMotion) {
    burningSlotIndex = index;
    render();
    await new Promise((r) => window.setTimeout(r, 280));
  }
  try {
    snapshot = await bridge.clearSlot(index);
    burningSlotIndex = null;
    await refreshInspector();
    render();
    syncBurnTicker();
    if (wasSecret) {
      toast.show({
        kind: "burn",
        title: `Slot ${index + 1} burned`,
        detail: "Cleared from RAM & matching clipboard",
      });
    }
  } catch (err) {
    burningSlotIndex = null;
    toast.show({ kind: "warn", title: "Clear failed", detail: String(err) });
  }
}

async function handleBurnAllSecrets(): Promise<void> {
  try {
    snapshot = await bridge.burnAllSecrets();
    await refreshInspector();
    render();
    syncBurnTicker();
  } catch (err) {
    toast.show({ kind: "warn", title: "Burn failed", detail: String(err) });
  }
}

async function handleToggleTheme(): Promise<void> {
  if (!snapshot) return;
  const nextTheme = snapshot.settings.theme === "dark" ? "light" : "dark";
  try {
    snapshot = await bridge.updateSettings({ ...snapshot.settings, theme: nextTheme });
    applyAppearance(snapshot.settings);
    render();
  } catch (err) {
    toast.show({ kind: "warn", title: "Theme update failed", detail: String(err) });
  }
}

async function handleToggleStrictMask(): Promise<void> {
  if (!snapshot) return;
  const nextMask = !snapshot.settings.strictSecretMask;
  try {
    snapshot = await bridge.updateSettings({ ...snapshot.settings, strictSecretMask: nextMask });
    applyAppearance(snapshot.settings);
    await refreshInspector();
    render();
    toast.show({
      kind: "stash",
      title: nextMask ? "Zero-leak masking ON" : "Zero-leak masking OFF",
      detail: nextMask
        ? "Secrets render as ••••••••••••••••"
        : "Short prefix/suffix hints restored",
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Mask toggle failed", detail: String(err) });
  }
}

async function handleExportDeck(): Promise<void> {
  try {
    const json = await bridge.exportDeckJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clipchord-deck-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.show({
      kind: "stash",
      title: "Deck exported",
      detail: "clipchord-deck-backup.json (secrets excluded)",
    });
  } catch (err) {
    toast.show({ kind: "warn", title: "Export failed", detail: String(err) });
  }
}

async function setTransformMode(mode: TransformMode): Promise<void> {
  activeTransform = mode;
  const primaryIdx = TRANSFORM_MODES.indexOf(mode);
  const track = islandEl.querySelector<HTMLElement>("[data-dial-track]");
  if (track) {
    track.style.setProperty("--dial-idx", String(Math.max(0, primaryIdx)));
    track.classList.toggle("dial-track--ext", primaryIdx < 0);
  }
  islandEl.querySelectorAll<HTMLButtonElement>("[data-dial-mode]").forEach((btn) => {
    const active = btn.dataset.dialMode === mode;
    btn.classList.toggle("dial-btn--active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  islandEl.querySelectorAll<HTMLButtonElement>("[data-ext-mode]").forEach((btn) => {
    const active = btn.dataset.extMode === mode;
    btn.classList.toggle("ext-chip--active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  const moreBtn = islandEl.querySelector<HTMLButtonElement>(
    "[data-action='toggle-more-transforms']",
  );
  if (moreBtn) {
    const isExt = EXTENDED_TRANSFORM_MODES.includes(mode);
    moreBtn.classList.toggle("more-dial-btn--active", isExt || moreTransformsOpen);
    moreBtn.textContent = isExt ? mode : "+5";
  }
  await refreshInspector();
}

function saveInlineLabel(idx: number, rawValue: string): void {
  if (editingLabelSlot !== idx) return;
  editingLabelSlot = null;
  void (async () => {
    try {
      snapshot = await bridge.setSlotLabel(idx, rawValue || null);
    } catch (err) {
      toast.show({ kind: "warn", title: "Label failed", detail: String(err) });
    }
    render();
  })();
}

// ---------------------------------------------------------------------------
// Rendering (Full structural + Targeted list updates)
// ---------------------------------------------------------------------------

function updateHistoryListDom(): void {
  if (!snapshot) return;
  const listEl = islandEl.querySelector<HTMLElement>("#history-list");
  const countEl = islandEl.querySelector<HTMLElement>("#history-count");
  if (!listEl) return;
  const { html, count } = renderHistoryRowsHtml(snapshot, {
    query: historyQuery,
    filter: historyFilter,
  });
  listEl.innerHTML = html;
  if (countEl) countEl.textContent = `${count} shown · max 40`;
}

function updatePaletteListDom(): void {
  currentPaletteItems = currentPaletteList();
  if (paletteCursor >= currentPaletteItems.length) {
    paletteCursor = Math.max(0, currentPaletteItems.length - 1);
  }
  const listEl = islandEl.querySelector<HTMLElement>("#palette-list");
  if (!listEl) return;
  listEl.innerHTML = renderPaletteRowsHtml(currentPaletteItems, paletteCursor);
}

function render(): void {
  if (!snapshot) return;
  currentPaletteItems = currentPaletteList();
  if (paletteCursor >= currentPaletteItems.length) {
    paletteCursor = Math.max(0, currentPaletteItems.length - 1);
  }

  islandEl.innerHTML = [
    renderCompactLayer(snapshot),
    renderToastLayer(toast.getActive()),
    renderExpandedLayer(snapshot, {
      focusedSlot,
      editingLabelSlot,
      stashArmed,
      burningSlotIndex,
      activeTransform,
      moreTransformsOpen,
    }),
    renderHistoryLayer(snapshot, { query: historyQuery, filter: historyFilter }),
    renderPaletteLayer(currentPaletteItems, { query: paletteQuery, cursor: paletteCursor }),
    renderSettingsLayer(snapshot, settingsDraft, settingsError),
  ].join("");

  if (islandState === "expanded") {
    updateInspectorDom();
    if (editingLabelSlot !== null) {
      const inp = islandEl.querySelector<HTMLInputElement>(
        `[data-label-input="${editingLabelSlot}"]`,
      );
      inp?.focus();
      inp?.select();
    }
  }
}

// ---------------------------------------------------------------------------
// Single Root Event Delegation (attached once at bootstrap)
// ---------------------------------------------------------------------------

function bindRootListeners(): void {
  islandEl.addEventListener("click", async (e) => {
    const target = e.target as HTMLElement | null;
    if (!target || target.closest("[data-label-input]")) return;

    const actionEl = target.closest<HTMLElement>("[data-action]");
    if (actionEl) {
      e.stopPropagation();
      const action = actionEl.dataset.action;
      if (action === "expand-island") {
        toast.clear();
        setIslandState("expanded", { resetDial: true });
      } else if (action === "collapse") {
        setIslandState("compact");
        if (inTauri) await bridge.collapseIsland();
      } else if (action === "open-settings") {
        setIslandState("settings");
      } else if (action === "open-history") {
        setIslandState("history");
      } else if (action === "open-palette") {
        setIslandState("palette");
      } else if (action === "back-to-deck") {
        setIslandState("expanded");
      } else if (action === "toggle-theme") {
        await handleToggleTheme();
      } else if (action === "arm-stash") {
        stashArmed = !stashArmed;
        render();
      } else if (action === "toggle-more-transforms") {
        moreTransformsOpen = !moreTransformsOpen;
        render();
      } else if (action === "refresh-staged") {
        snapshot = await bridge.refreshStagedClipboard();
        render();
      } else if (action === "enqueue-staged") {
        await handleEnqueueStaged();
      } else if (action === "pop-zipper") {
        await handlePopZipper();
      } else if (action === "clear-zipper") {
        snapshot = await bridge.clearZipper();
        render();
        syncBurnTicker();
      } else if (action === "clear-history") {
        snapshot = await bridge.clearHistory();
        render();
        syncBurnTicker();
      } else if (action === "burn-all") {
        await handleBurnAllSecrets();
      } else if (action === "retry-persist") {
        try {
          snapshot = await bridge.retryPersistDeck();
          render();
        } catch (err) {
          toast.show({ kind: "warn", title: "Retry failed", detail: String(err) });
        }
      } else if (action === "refresh-capability") {
        snapshot = await bridge.refreshPasteCapability();
        render();
        toast.show({
          kind: "stash",
          title:
            snapshot.pasteCapability.mode === "autoPaste"
              ? "Auto-Paste available"
              : "Still Copy-Only",
          detail: snapshot.pasteCapability.reason ?? "Permission detected",
        });
      } else if (action === "export-deck") {
        await handleExportDeck();
      } else if (action === "import-deck") {
        islandEl.querySelector<HTMLInputElement>("#deck-import-file")?.click();
      } else if (action === "copy-inspector") {
        const slot = snapshot?.slots[focusedSlot];
        if (!slot) {
          toast.show({
            kind: "warn",
            title: `Slot ${focusedSlot + 1} empty`,
            detail: "Nothing to copy from this slot",
          });
          return;
        }
        try {
          const outcome = await bridge.copySlotTransformed(focusedSlot, activeTransform);
          snapshot = outcome.snapshot;
          if (outcome.previewOutput && playground) {
            playground.receivePaste(
              outcome.previewOutput,
              slot.label ? `Slot ${focusedSlot + 1} (${slot.label})` : `Slot ${focusedSlot + 1}`,
              outcome.transformUsed,
            );
          }
          const modeLabel = outcome.transformFallback ? "RAW fallback" : outcome.transformUsed;
          toast.show({
            kind: "stash",
            title: `Copied S${focusedSlot + 1} · ${modeLabel}`,
            detail: outcome.transformFallback ?? "Ready to paste",
          });
        } catch (err) {
          toast.show({ kind: "warn", title: "Copy failed", detail: String(err) });
        }
      }
      return;
    }

    const toolBtn = target.closest<HTMLButtonElement>("[data-tool]");
    if (toolBtn) {
      e.stopPropagation();
      const idx = Number(toolBtn.dataset.idx);
      const tool = toolBtn.dataset.tool;
      if (tool === "label") {
        editingLabelSlot = idx;
        render();
      } else if (tool === "lock") {
        try {
          snapshot = await bridge.toggleLockSlot(idx);
          render();
        } catch (err) {
          toast.show({ kind: "warn", title: "Cannot lock", detail: String(err) });
        }
      } else if (tool === "shield") {
        try {
          snapshot = await bridge.toggleSecretOverride(idx);
          await refreshInspector();
          render();
          syncBurnTicker();
        } catch (err) {
          toast.show({ kind: "warn", title: "Shield error", detail: String(err) });
        }
      } else if (tool === "clear") {
        await handleClearOrBurnSlot(idx);
      }
      return;
    }

    const dialBtn = target.closest<HTMLButtonElement>("[data-dial-mode], [data-ext-mode]");
    if (dialBtn) {
      e.stopPropagation();
      const mode = (dialBtn.dataset.dialMode ?? dialBtn.dataset.extMode) as TransformMode;
      void setTransformMode(mode);
      return;
    }

    const slotEl = target.closest<HTMLElement>("[data-slot]");
    if (slotEl) {
      const idx = Number(slotEl.dataset.slot);
      if (editingLabelSlot === idx) return;
      focusedSlot = idx;
      if (stashArmed) await handleStashSlot(idx);
      else await handlePasteSlot(idx);
      return;
    }

    const filterBtn = target.closest<HTMLButtonElement>("[data-hist-filter]");
    if (filterBtn) {
      historyFilter = filterBtn.dataset.histFilter as "ALL" | ContentKind;
      islandEl.querySelectorAll<HTMLButtonElement>("[data-hist-filter]").forEach((btn) => {
        const active = btn.dataset.histFilter === historyFilter;
        btn.classList.toggle("filter-chip--active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      updateHistoryListDom();
      return;
    }

    const histPaste = target.closest<HTMLButtonElement>("[data-hist-paste]");
    if (histPaste) {
      void handlePasteHistoryItem(Number(histPaste.dataset.histPaste));
      return;
    }
    const histPin = target.closest<HTMLButtonElement>("[data-hist-pin]");
    if (histPin) {
      void handlePinHistoryItem(Number(histPin.dataset.histPin));
      return;
    }
    const histDel = target.closest<HTMLButtonElement>("[data-hist-del]");
    if (histDel) {
      snapshot = await bridge.deleteHistoryItem(Number(histDel.dataset.histDel));
      render();
      syncBurnTicker();
      return;
    }

    const paletteBtn = target.closest<HTMLButtonElement>("[data-palette-idx]");
    if (paletteBtn) {
      const item = currentPaletteItems[Number(paletteBtn.dataset.paletteIdx)];
      if (item) void item.run();
      return;
    }

    if (target.closest("#set-autopaste") && settingsDraft) {
      settingsDraft.autoPaste = !settingsDraft.autoPaste;
      const btn = islandEl.querySelector<HTMLButtonElement>("#set-autopaste");
      if (btn) {
        btn.classList.toggle("switch-btn--on", settingsDraft.autoPaste);
        btn.setAttribute("aria-checked", String(settingsDraft.autoPaste));
        btn.textContent = settingsDraft.autoPaste ? "ON" : "OFF";
      }
      return;
    }
    if (target.closest("#set-strict-mask") && settingsDraft) {
      settingsDraft.strictSecretMask = !settingsDraft.strictSecretMask;
      const btn = islandEl.querySelector<HTMLButtonElement>("#set-strict-mask");
      if (btn) {
        btn.classList.toggle("switch-btn--on", settingsDraft.strictSecretMask);
        btn.setAttribute("aria-checked", String(settingsDraft.strictSecretMask));
        btn.textContent = settingsDraft.strictSecretMask ? "ON" : "OFF";
      }
      return;
    }
    if (target.closest("#set-watch-clipboard") && settingsDraft) {
      settingsDraft.watchClipboard = !settingsDraft.watchClipboard;
      const btn = islandEl.querySelector<HTMLButtonElement>("#set-watch-clipboard");
      if (btn) {
        btn.classList.toggle("switch-btn--on", settingsDraft.watchClipboard);
        btn.setAttribute("aria-checked", String(settingsDraft.watchClipboard));
        btn.textContent = settingsDraft.watchClipboard ? "ON" : "OFF";
      }
      return;
    }
    if (target.closest("#set-reduced-motion") && settingsDraft) {
      settingsDraft.reducedMotion = !settingsDraft.reducedMotion;
      const btn = islandEl.querySelector<HTMLButtonElement>("#set-reduced-motion");
      if (btn) {
        btn.classList.toggle("switch-btn--on", settingsDraft.reducedMotion);
        btn.setAttribute("aria-checked", String(settingsDraft.reducedMotion));
        btn.textContent = settingsDraft.reducedMotion ? "ON" : "OFF";
      }
      return;
    }
    if (target.closest("#set-save") && settingsDraft) {
      try {
        snapshot = await bridge.updateSettings(settingsDraft);
        settingsError = "";
        applyAppearance(snapshot.settings);
        setIslandState("expanded");
        toast.show({ kind: "stash", title: "Settings saved", detail: "Preferences persisted" });
      } catch (err) {
        settingsError = String(err);
        render();
      }
    }
  });

  islandEl.addEventListener("mouseover", (e) => {
    if (editingLabelSlot !== null || islandState !== "expanded") return;
    const slotEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-slot]");
    if (!slotEl) return;
    const idx = Number(slotEl.dataset.slot);
    if (focusedSlot !== idx) {
      focusedSlot = idx;
      islandEl.querySelectorAll(".keycap--focused").forEach((el) => {
        el.classList.remove("keycap--focused");
      });
      slotEl.classList.add("keycap--focused");
      void refreshInspector();
    }
  });

  islandEl.addEventListener("focusin", (e) => {
    if (editingLabelSlot !== null || islandState !== "expanded") return;
    const slotEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-slot]");
    if (!slotEl) return;
    const idx = Number(slotEl.dataset.slot);
    if (focusedSlot !== idx) {
      focusedSlot = idx;
      islandEl.querySelectorAll(".keycap--focused").forEach((el) => {
        el.classList.remove("keycap--focused");
      });
      slotEl.classList.add("keycap--focused");
      void refreshInspector();
    }
  });

  islandEl.addEventListener("focusout", (e) => {
    const inp = (e.target as HTMLElement | null)?.closest<HTMLInputElement>("[data-label-input]");
    if (inp) saveInlineLabel(Number(inp.dataset.labelInput), inp.value);
  });

  islandEl.addEventListener("input", (e) => {
    const target = e.target as HTMLInputElement | null;
    if (!target) return;
    if (target.id === "history-search") {
      historyQuery = target.value;
      updateHistoryListDom();
    } else if (target.id === "palette-input") {
      paletteQuery = target.value;
      paletteCursor = 0;
      updatePaletteListDom();
    } else if (target.id === "set-ttl" && settingsDraft) {
      settingsDraft.secretTtlSeconds = Number(target.value);
      const valEl = islandEl.querySelector<HTMLElement>("#set-ttl-val");
      if (valEl) valEl.textContent = `${target.value}s`;
    } else if (target.id === "set-delay" && settingsDraft) {
      settingsDraft.pasteDelayMs = Number(target.value);
      const valEl = islandEl.querySelector<HTMLElement>("#set-delay-val");
      if (valEl) valEl.textContent = `${target.value}ms`;
    } else if (target.id === "set-toggle-chord" && settingsDraft) {
      settingsDraft.toggleChord = target.value;
    } else if (target.id === "set-pop-chord" && settingsDraft) {
      settingsDraft.popChord = target.value;
    }
  });

  islandEl.addEventListener("change", async (e) => {
    const input = e.target as HTMLInputElement | null;
    if (input?.id === "deck-import-file" && input.files?.[0]) {
      try {
        const text = await input.files[0].text();
        snapshot = await bridge.importDeckJson(text);
        input.value = "";
        render();
      } catch (err) {
        input.value = "";
        toast.show({ kind: "warn", title: "Import failed", detail: String(err) });
      }
    }
  });

  islandEl.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.matches("[data-label-input]")) {
      const inp = target as HTMLInputElement;
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        saveInlineLabel(Number(inp.dataset.labelInput), inp.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        editingLabelSlot = null;
        render();
      }
      return;
    }

    if (target?.id === "palette-input") {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        if (currentPaletteItems.length) {
          paletteCursor = (paletteCursor + 1) % currentPaletteItems.length;
        }
        islandEl.querySelectorAll(".palette-row").forEach((r, i) => {
          const active = i === paletteCursor;
          r.classList.toggle("palette-row--active", active);
          r.setAttribute("aria-selected", String(active));
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        if (currentPaletteItems.length) {
          paletteCursor =
            (paletteCursor - 1 + currentPaletteItems.length) % currentPaletteItems.length;
        }
        islandEl.querySelectorAll(".palette-row").forEach((r, i) => {
          const active = i === paletteCursor;
          r.classList.toggle("palette-row--active", active);
          r.setAttribute("aria-selected", String(active));
        });
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const item = currentPaletteItems[paletteCursor];
        if (item) void item.run();
      }
    }
  });
}

window.addEventListener("keydown", (e) => {
  void handleAppKeydown(e, {
    getIslandState: () => islandState,
    getEditingLabelSlot: () => editingLabelSlot,
    clearEditingLabelSlot: () => {
      editingLabelSlot = null;
    },
    getStashArmed: () => stashArmed,
    setStashArmed: (armed) => {
      stashArmed = armed;
    },
    getMoreTransformsOpen: () => moreTransformsOpen,
    getActiveTransform: () => activeTransform,
    getFocusedSlot: () => focusedSlot,
    setFocusedSlot: (slot) => {
      focusedSlot = slot;
    },
    setIslandState,
    collapseToCompact: async () => {
      setIslandState("compact");
      if (inTauri) await bridge.collapseIsland();
    },
    setTransformMode,
    handleStashSlot,
    handlePasteSlot,
    handleEnqueueStaged,
    handlePopZipper,
    rerender: render,
    onFocusSlotChanged: async (idx) => {
      islandEl.querySelectorAll(".keycap--focused").forEach((el) => {
        el.classList.remove("keycap--focused");
      });
      islandEl.querySelector(`[data-slot="${idx}"]`)?.classList.add("keycap--focused");
      await refreshInspector();
    },
  });
});

async function init(): Promise<void> {
  bindRootListeners();
  [snapshot, transformRegistry] = await Promise.all([bridge.getSnapshot(), bridge.getTransforms()]);
  applyAppearance(snapshot.settings);

  await bridge.onDeckUpdated((next) => {
    snapshot = next;
    applyAppearance(next.settings);
    render();
    syncBurnTicker();
  });

  await bridge.onHudMode((mode) => {
    if (mode === "expanded") setIslandState("expanded", { resetDial: true });
    else if (mode === "settings") setIslandState("settings");
    else setIslandState("compact");
  });

  await bridge.onToast((payload) => {
    toast.show(payload);
  });

  if (!inTauri) {
    playground = createPlayground({
      onToggleIsland: () => {
        if (isPanelOpen(islandState)) setIslandState("compact");
        else setIslandState("expanded", { resetDial: true });
      },
      onDemoTransform: (mode) => {
        void (async () => {
          focusedSlot = 0;
          moreTransformsOpen = mode === "ZOD";
          if (islandState !== "expanded") setIslandState("expanded");
          else render();
          await setTransformMode(mode);
        })();
      },
      onOpenPalette: () => {
        setIslandState("palette");
      },
      onToggleStrictMask: () => {
        void (async () => {
          if (islandState === "compact") setIslandState("expanded");
          await handleToggleStrictMask();
        })();
      },
      onLoadOAuthZipper: async () => {
        if (!bridge.enqueueDemoItems) return;
        snapshot = await bridge.enqueueDemoItems([
          "oauth_client_demo_01",
          ["sk", "test", "demoQueueSecret889911aB"].join("_"),
          "https://auth.clipchord.dev/callback",
        ]);
        render();
        syncBurnTicker();
      },
      onQuickPopZipper: () => {
        void handlePopZipper();
      },
    });
    playground.mount(playgroundEl);
  }

  render();
  syncBurnTicker();

  if (!inTauri && !new URLSearchParams(window.location.search).has("compact")) {
    window.setTimeout(() => {
      if (islandState === "compact") setIslandState("expanded", { resetDial: true });
    }, 450);
  }
}

void init();
