import { createBridge, isTauriRuntime } from "./bridge";
import { createPlayground, type PlaygroundController } from "./playground";
import "./styles.css";
import {
  ALL_TRANSFORM_MODES,
  EXTENDED_TRANSFORM_MODES,
  TRANSFORM_MODES,
  type AppSettings,
  type ContentKind,
  type DeckSnapshot,
  type IslandState,
  type QueueItemView,
  type ToastEventPayload,
  type TransformMeta,
  type TransformMode,
  type TransformResult,
} from "./types";

const bridge = createBridge();
const inTauri = isTauriRuntime();

const islandEl = document.getElementById("island") as HTMLElement;
const playgroundEl = document.getElementById("playground") as HTMLElement;

if (!inTauri) {
  document.body.classList.add("is-browser");
}

// Inline minimal hardware SVG icons
const ICONS = {
  lock: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  unlock: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>`,
  shield: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  flame: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c1 4 5 6.5 5 11a5 5 0 0 1-10 0c0-2.5 1.5-4.5 2.5-5.5.5 2 1.5 2.5 2.5 2.5 0-3-1-5.5 0-8z"/></svg>`,
  trash: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>`,
  edit: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  pin: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1h1V4H7v2h1a1 1 0 0 1 1 1Z"/></svg>`,
  search: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  history: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
  gear: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
  sun: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  collapse: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>`,
  refresh: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
  zipper: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>`,
  warn: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>`,
  paste: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="4" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>`,
};

const HISTORY_FILTERS: Array<"ALL" | ContentKind> = [
  "ALL",
  "JSON",
  "CODE",
  "CMD",
  "URL",
  "EMAIL",
  "SECRET",
];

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
let activeToast: ToastEventPayload | null = null;
let toastTimer: number | null = null;
let burnTimerId: number | null = null;
let settingsDraft: AppSettings | null = null;
let settingsError = "";
let burningSlotIndex: number | null = null;
let previewSeq = 0;

// History view state
let historyQuery = "";
let historyFilter: "ALL" | ContentKind = "ALL";

// Command Palette state
let paletteQuery = "";
let paletteCursor = 0;

let playground: PlaygroundController | null = null;

interface PaletteItem {
  id: string;
  group: "ACTION" | "TRANSFORM" | "SLOT" | "HISTORY";
  title: string;
  subtitle: string;
  accent?: "amber" | "sage" | "vermilion";
  run: () => Promise<void> | void;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCountdown(msRemaining: number): string {
  const secs = Math.max(0, Math.ceil(msRemaining / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function applyTheme(theme: "dark" | "light"): void {
  document.documentElement.setAttribute("data-theme", theme);
}

function isPanelOpen(state: IslandState): boolean {
  return (
    state === "expanded" ||
    state === "history" ||
    state === "palette" ||
    state === "settings"
  );
}

function setIslandState(next: IslandState, opts?: { resetDial?: boolean }): void {
  const wasClosed = islandState === "compact" || islandState === "toast";
  islandState = next;
  islandEl.className = `island island--${next}`;
  islandEl.dataset.state = next;
  document.body.classList.toggle("is-island-open", isPanelOpen(next));

  if (next !== "expanded") {
    editingLabelSlot = null;
  }
  if (!isPanelOpen(next)) {
    hideInlineToast();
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

function hideInlineToast(): void {
  const el = document.getElementById("inline-toast");
  if (!el) return;
  el.classList.remove("inline-toast--visible");
  el.hidden = true;
}

function showInlineToast(payload: ToastEventPayload): void {
  const el = document.getElementById("inline-toast");
  if (!el) return;
  const icon =
    payload.kind === "burn"
      ? ICONS.flame
      : payload.kind === "zipper"
        ? ICONS.zipper
        : payload.kind === "warn"
          ? ICONS.warn
          : ICONS.check;
  const detail = payload.detail
    ? `<span class="inline-toast-detail">${esc(payload.detail)}</span>`
    : "";
  el.innerHTML = `
    <span class="toast-orb toast-orb--${payload.kind} inline-toast-orb">${icon}</span>
    <span class="inline-toast-copy">
      <span class="inline-toast-title">${esc(payload.title)}</span>
      ${detail}
    </span>
  `;
  el.hidden = false;
  requestAnimationFrame(() => {
    el.classList.add("inline-toast--visible");
  });
}

function showToast(payload: ToastEventPayload, durationMs = 2200): void {
  activeToast = payload;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  if (islandState === "compact" || islandState === "toast") {
    hideInlineToast();
    setIslandState("toast");
    toastTimer = window.setTimeout(() => {
      if (islandState === "toast") {
        setIslandState("compact");
      }
      activeToast = null;
    }, durationMs);
  } else {
    showInlineToast(payload);
    toastTimer = window.setTimeout(() => {
      hideInlineToast();
      activeToast = null;
    }, durationMs);
  }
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
  if (!tagEl || !codeEl || !snapshot) return;

  const slot = snapshot.slots[focusedSlot];
  if (!slot) {
    tagEl.className = "inspector-tag";
    tagEl.textContent = `SLOT ${focusedSlot + 1}`;
    codeEl.textContent = `Empty slot — press Shift+${focusedSlot + 1} to stash staged clipboard.`;
    return;
  }

  if (currentPreview?.redacted) {
    tagEl.className = "inspector-tag inspector-tag--redacted";
    tagEl.textContent = `SHIELD · ${activeTransform}`;
    codeEl.textContent = currentPreview.output;
    return;
  }

  if (currentPreview && !currentPreview.applied) {
    tagEl.className = "inspector-tag inspector-tag--error";
    tagEl.textContent = `${activeTransform} N/A`;
    codeEl.textContent = currentPreview.fallbackReason ?? "Transform unavailable for this slot.";
    return;
  }

  tagEl.className = "inspector-tag";
  tagEl.textContent = `S${focusedSlot + 1} · ${activeTransform}`;
  const raw = currentPreview?.output ?? slot.preview;
  const oneLine = raw.replace(/\r?\n/g, " ").trim();
  const warn = currentPreview?.warning ? `  · ${currentPreview.warning}` : "";
  codeEl.textContent = `${oneLine}${warn}`;
}

function updateBurnCountdowns(): void {
  if (!snapshot) return;
  const now = Date.now();

  const pillSecret = islandEl.querySelector<HTMLElement>("[data-pill-secret]");
  if (pillSecret && snapshot.nextExpiryMs) {
    pillSecret.textContent = formatCountdown(snapshot.nextExpiryMs - now);
  }

  for (const slot of snapshot.slots) {
    if (!slot || !slot.isSecret || !slot.expiresAtMs || !slot.ttlSeconds) continue;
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
      showToast({ kind: "warn", title: `Slot ${index + 1} empty`, detail: "Nothing staged to stash" });
    }
    return;
  }

  islandEl.querySelector<HTMLElement>(`[data-slot="${index}"]`)?.classList.add("keycap--pressed");

  try {
    const outcome = await bridge.pasteSlot(index, activeTransform);
    snapshot = outcome.snapshot;
    if (outcome.previewOutput && playground) {
      playground.receivePaste(outcome.previewOutput, slot.label ? `Slot ${index + 1} (${slot.label})` : `Slot ${index + 1}`, outcome.transformUsed);
    }
    const modeLabel = outcome.transformFallback ? "RAW fallback" : outcome.transformUsed;
    const deliveryLabel = outcome.delivery === "autoPasted" ? "Auto-pasted" : "Copied to clipboard";
    setIslandState("compact");
    showToast({
      kind: "paste",
      title: `Slot ${index + 1} · ${modeLabel}`,
      detail: outcome.transformFallback ?? deliveryLabel,
    });
  } catch (err) {
    showToast({ kind: "warn", title: "Paste failed", detail: String(err) });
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
    showToast({
      kind: "paste",
      title: `History pasted · ${outcome.transformUsed}`,
      detail: outcome.delivery === "autoPasted" ? "Auto-pasted" : "Copied to clipboard",
    });
  } catch (err) {
    showToast({ kind: "warn", title: "Paste failed", detail: String(err) });
  }
}

async function handlePinHistoryItem(id: number): Promise<void> {
  if (!snapshot) return;
  const emptyIdx = snapshot.slots.findIndex((s) => s === null);
  const target = emptyIdx >= 0 ? emptyIdx : snapshot.slots.findIndex((s) => !s?.locked);
  if (target < 0) {
    showToast({ kind: "warn", title: "All slots locked", detail: "Unlock a slot to pin" });
    return;
  }
  try {
    snapshot = await bridge.pinHistoryToSlot(id, target);
    focusedSlot = target;
    render();
    showToast({ kind: "stash", title: `Pinned to Slot ${target + 1}`, detail: null });
  } catch (err) {
    showToast({ kind: "warn", title: "Pin failed", detail: String(err) });
  }
}

async function handleStashSlot(index: number): Promise<void> {
  if (!snapshot?.staged || snapshot.staged.emptyReason) {
    showToast({ kind: "warn", title: "Nothing staged", detail: "Copy text first, then refresh" });
    return;
  }
  try {
    snapshot = await bridge.commitStagedToSlot(snapshot.staged.captureId, index);
    stashArmed = false;
    focusedSlot = index;
    await refreshInspector();
    render();
    showToast({
      kind: "stash",
      title: `Stashed to Slot ${index + 1}`,
      detail: snapshot.slots[index]?.isSecret ? "Shielded in RAM only" : snapshot.slots[index]?.kind ?? null,
    });
  } catch (err) {
    showToast({ kind: "warn", title: "Stash blocked", detail: String(err) });
  }
}

async function handleEnqueueStaged(): Promise<void> {
  if (!snapshot?.staged || snapshot.staged.emptyReason) {
    showToast({ kind: "warn", title: "Nothing staged", detail: "Clipboard has no text" });
    return;
  }
  try {
    snapshot = await bridge.commitStagedToQueue(snapshot.staged.captureId);
    render();
    syncBurnTicker();
  } catch (err) {
    showToast({ kind: "warn", title: "Queue full", detail: String(err) });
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
    showToast({
      kind: "zipper",
      title: `Zipper popped · ${outcome.transformUsed}`,
      detail: left === 0 ? "Queue now empty" : `${left} remaining in tape`,
    });
  } catch (err) {
    showToast({ kind: "warn", title: "Zipper empty", detail: String(err) });
  }
}

async function handleClearOrBurnSlot(index: number): Promise<void> {
  const slot = snapshot?.slots[index];
  if (!slot) return;
  const wasSecret = slot.isSecret;
  if (wasSecret) {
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
      showToast({ kind: "burn", title: `Slot ${index + 1} burned`, detail: "Cleared from RAM & matching clipboard" });
    }
  } catch (err) {
    burningSlotIndex = null;
    showToast({ kind: "warn", title: "Clear failed", detail: String(err) });
  }
}

async function handleBurnAllSecrets(): Promise<void> {
  try {
    snapshot = await bridge.burnAllSecrets();
    await refreshInspector();
    render();
    syncBurnTicker();
  } catch (err) {
    showToast({ kind: "warn", title: "Burn failed", detail: String(err) });
  }
}

async function handleToggleLock(index: number): Promise<void> {
  try {
    snapshot = await bridge.toggleLockSlot(index);
    render();
  } catch (err) {
    showToast({ kind: "warn", title: "Cannot lock", detail: String(err) });
  }
}

async function handleToggleSecret(index: number): Promise<void> {
  try {
    snapshot = await bridge.toggleSecretOverride(index);
    await refreshInspector();
    render();
    syncBurnTicker();
  } catch (err) {
    showToast({ kind: "warn", title: "Shield error", detail: String(err) });
  }
}

async function handleToggleTheme(): Promise<void> {
  if (!snapshot) return;
  const nextTheme = snapshot.settings.theme === "dark" ? "light" : "dark";
  try {
    snapshot = await bridge.updateSettings({ ...snapshot.settings, theme: nextTheme });
    applyTheme(nextTheme);
    render();
  } catch (err) {
    showToast({ kind: "warn", title: "Theme update failed", detail: String(err) });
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
    btn.classList.toggle("dial-btn--active", btn.dataset.dialMode === mode);
  });
  islandEl.querySelectorAll<HTMLButtonElement>("[data-ext-mode]").forEach((btn) => {
    btn.classList.toggle("ext-chip--active", btn.dataset.extMode === mode);
  });
  const moreBtn = islandEl.querySelector<HTMLButtonElement>("[data-action='toggle-more-transforms']");
  if (moreBtn) {
    const isExt = EXTENDED_TRANSFORM_MODES.includes(mode);
    moreBtn.classList.toggle("more-dial-btn--active", isExt || moreTransformsOpen);
    moreBtn.textContent = isExt ? mode : "+5";
  }
  await refreshInspector();
}

function buildPaletteItems(): PaletteItem[] {
  if (!snapshot) return [];
  const q = paletteQuery.trim().toLowerCase();
  const items: PaletteItem[] = [];

  // Actions
  const actions: PaletteItem[] = [
    {
      id: "act-burn",
      group: "ACTION",
      title: "Burn All Secrets",
      subtitle: `${snapshot.secretCount} active across slots, queue & history`,
      accent: "vermilion",
      run: async () => {
        await handleBurnAllSecrets();
        setIslandState("expanded");
      },
    },
    {
      id: "act-history",
      group: "ACTION",
      title: "Open Searchable History",
      subtitle: `${snapshot.history.length} recent clipboard entries`,
      accent: "sage",
      run: () => setIslandState("history"),
    },
    {
      id: "act-theme",
      group: "ACTION",
      title: `Switch to ${snapshot.settings.theme === "dark" ? "Rams Ceramic (Light)" : "Studio Carbon (Dark)"}`,
      subtitle: "Toggle hardware chassis theme",
      run: async () => {
        await handleToggleTheme();
        setIslandState("expanded");
      },
    },
    {
      id: "act-refresh",
      group: "ACTION",
      title: "Refresh Staged Clipboard",
      subtitle: "Snapshot current OS clipboard into staging strip",
      run: async () => {
        snapshot = await bridge.refreshStagedClipboard();
        setIslandState("expanded");
      },
    },
    {
      id: "act-clear-q",
      group: "ACTION",
      title: "Clear Zipper Queue",
      subtitle: `${snapshot.queue.length} queued items`,
      run: async () => {
        snapshot = await bridge.clearZipper();
        setIslandState("expanded");
      },
    },
    {
      id: "act-clear-hist",
      group: "ACTION",
      title: "Clear History",
      subtitle: `Remove all ${snapshot.history.length} history entries`,
      run: async () => {
        snapshot = await bridge.clearHistory();
        setIslandState("expanded");
      },
    },
    {
      id: "act-settings",
      group: "ACTION",
      title: "Open Settings",
      subtitle: "Shortcuts, secret TTL & paste delay",
      run: () => setIslandState("settings"),
    },
  ];
  items.push(...actions);

  // All 10 Transforms
  const reg = transformRegistry.length
    ? transformRegistry
    : ALL_TRANSFORM_MODES.map((m) => ({
        mode: m,
        label: m,
        description: `Switch transform dial to ${m}`,
        primary: TRANSFORM_MODES.includes(m),
      }));
  for (const meta of reg) {
    items.push({
      id: `tx-${meta.mode}`,
      group: "TRANSFORM",
      title: `Transform: ${meta.label}`,
      subtitle: meta.description,
      accent: meta.mode === activeTransform ? "amber" : undefined,
      run: async () => {
        moreTransformsOpen = !meta.primary;
        setIslandState("expanded");
        await setTransformMode(meta.mode);
      },
    });
  }

  // Occupied slots
  for (const slot of snapshot.slots) {
    if (!slot) continue;
    const labelStr = slot.label ? ` · ${slot.label}` : "";
    items.push({
      id: `slot-${slot.index}`,
      group: "SLOT",
      title: `Slot ${slot.index + 1}${labelStr}`,
      subtitle: slot.preview.replace(/\r?\n/g, " "),
      accent: slot.isSecret ? "vermilion" : undefined,
      run: () => handlePasteSlot(slot.index),
    });
  }

  // History entries
  for (const h of snapshot.history.slice(0, 15)) {
    items.push({
      id: `hist-${h.id}`,
      group: "HISTORY",
      title: h.isSecret ? `Secret (${h.secretType ?? "MASKED"})` : h.kind,
      subtitle: h.preview.replace(/\r?\n/g, " "),
      accent: h.isSecret ? "vermilion" : undefined,
      run: () => handlePasteHistoryItem(h.id),
    });
  }

  if (!q) return items.slice(0, 14);
  return items
    .filter((item) =>
      `${item.group} ${item.title} ${item.subtitle}`.toLowerCase().includes(q),
    )
    .slice(0, 14);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function badgeClassForKind(kind: ContentKind): string {
  switch (kind) {
    case "SECRET":
      return "keycap-badge keycap-badge--secret";
    case "JSON":
      return "keycap-badge keycap-badge--json";
    case "CODE":
    case "CMD":
      return "keycap-badge keycap-badge--code";
    case "URL":
    case "EMAIL":
      return "keycap-badge keycap-badge--url";
    default:
      return "keycap-badge";
  }
}

function renderCompactLayer(snap: DeckSnapshot): string {
  const hasSecret = snap.secretCount > 0;
  const matrix = snap.slots
    .map((slot) => {
      if (!slot) return `<span class="mini-led"></span>`;
      if (slot.isSecret) return `<span class="mini-led mini-led--secret"></span>`;
      if (slot.locked) return `<span class="mini-led mini-led--locked"></span>`;
      return `<span class="mini-led mini-led--filled"></span>`;
    })
    .join("");

  const secretBadge =
    hasSecret && snap.nextExpiryMs
      ? `<span class="pill-badge pill-badge--secret" data-pill-secret>${formatCountdown(snap.nextExpiryMs - Date.now())}</span>`
      : "";
  const queueBadge =
    snap.queue.length > 0
      ? `<span class="pill-badge pill-badge--queue">Q${snap.queue.length}</span>`
      : "";
  const hintBadge =
    !secretBadge && !queueBadge
      ? `<span class="pill-badge">${esc(snap.settings.toggleChord)}</span>`
      : "";

  return `
    <div class="layer layer--compact" data-action="expand-island" role="button" tabindex="0" aria-label="Expand ClipChord Switchboard">
      <div class="pill-brand">
        <span class="aperture-ring">
          <span class="aperture-core ${hasSecret ? "aperture-core--secret" : ""}"></span>
        </span>
        <span class="pill-title">ClipChord</span>
      </div>
      <div class="mini-matrix" aria-hidden="true">${matrix}</div>
      <div class="pill-telemetry">
        ${secretBadge}
        ${queueBadge}
        ${hintBadge}
      </div>
    </div>
  `;
}

function renderToastLayer(): string {
  const toast = activeToast ?? { kind: "paste", title: "ClipChord Ready", detail: null };
  const icon =
    toast.kind === "burn"
      ? ICONS.flame
      : toast.kind === "zipper"
        ? ICONS.zipper
        : toast.kind === "warn"
          ? ICONS.warn
          : ICONS.check;

  return `
    <div class="layer layer--toast" data-action="expand-island" role="status" aria-live="polite">
      <div class="toast-orb toast-orb--${toast.kind}">${icon}</div>
      <div class="toast-copy">
        <div class="toast-title">${esc(toast.title)}</div>
        ${toast.detail ? `<div class="toast-detail">${esc(toast.detail)}</div>` : ""}
      </div>
      <div class="toast-wave toast-orb--${toast.kind}" style="background:transparent" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
    </div>
  `;
}

function renderExpandedLayer(snap: DeckSnapshot): string {
  const capLabel =
    snap.pasteCapability.mode === "autoPaste" && snap.settings.autoPaste
      ? "Auto-Paste"
      : "Copy-Only";

  const staged = snap.staged;
  const stagedPreview =
    !staged || staged.emptyReason
      ? esc(staged?.emptyReason ?? "No clipboard snapshot")
      : esc(staged.preview.replace(/\r?\n/g, " "));
  const stagedClass = !staged || staged.emptyReason
    ? "staged-preview staged-preview--empty"
    : staged.isSecret
      ? "staged-preview staged-preview--secret"
      : "staged-preview";

  const capsHtml = snap.slots
    .map((slot, idx) => {
      const num = idx + 1;
      const isFocused = idx === focusedSlot;
      const isBurning = burningSlotIndex === idx;
      if (!slot) {
        return `
          <div
            class="keycap keycap--empty ${isFocused ? "keycap--focused" : ""} ${stashArmed ? "keycap--stash-target" : ""}"
            data-slot="${idx}"
            style="--cap-i:${idx}"
            role="button"
            tabindex="0"
            aria-label="Slot ${num} empty"
          >
            <div class="keycap-top">
              <div class="keycap-legend-wrap">
                <span class="keycap-legend">${num}</span>
                <span class="keycap-badge">EMPTY</span>
              </div>
              <span class="led-dot"></span>
            </div>
            <div class="keycap-body keycap-body--empty">${stashArmed ? "Click to stash" : `+ Stash ⇧${num}`}</div>
          </div>
        `;
      }

      const now = Date.now();
      const remMs = slot.expiresAtMs ? Math.max(0, slot.expiresAtMs - now) : 0;
      const ratio =
        slot.isSecret && slot.ttlSeconds
          ? Math.min(1, remMs / (slot.ttlSeconds * 1000))
          : 0;
      const ledClass = slot.isSecret
        ? "led-dot led-dot--vermilion"
        : slot.locked
          ? "led-dot led-dot--sage"
          : "led-dot led-dot--amber";
      const badgeClass = badgeClassForKind(slot.isSecret ? "SECRET" : slot.kind);
      const legendText = slot.label ?? (slot.isSecret ? "SECRET" : slot.kind);
      const isEditing = editingLabelSlot === idx;

      return `
        <div
          class="keycap ${isFocused ? "keycap--focused" : ""} ${isBurning ? "keycap--burning" : ""} ${stashArmed ? "keycap--stash-target" : ""}"
          data-slot="${idx}"
          style="--cap-i:${idx}"
          role="button"
          tabindex="0"
          aria-label="Slot ${num} ${esc(legendText)}"
        >
          <div class="keycap-top">
            <div class="keycap-legend-wrap">
              <span class="keycap-legend">${num}</span>
              ${
                isEditing
                  ? `<input class="label-inline-input" data-label-input="${idx}" type="text" maxlength="20" value="${esc(slot.label ?? "")}" placeholder="${slot.kind}" />`
                  : `<span class="${badgeClass} keycap-label-text" title="Click pencil to rename">${esc(legendText)}</span>`
              }
            </div>
            <div class="keycap-right">
              <span class="keycap-telemetry">
                ${slot.isSecret ? `<span class="keycap-ttl" data-slot-ttl="${idx}">${formatCountdown(remMs)}</span>` : ""}
                <span class="${ledClass}"></span>
              </span>
              <div class="keycap-actions">
                <button type="button" class="cap-tool" data-tool="label" data-idx="${idx}" title="Rename slot label">${ICONS.edit}</button>
                ${
                  slot.isSecret
                    ? ""
                    : `<button type="button" class="cap-tool ${slot.locked ? "cap-tool--active" : ""}" data-tool="lock" data-idx="${idx}" title="${slot.locked ? "Unlock slot" : "Lock slot"}">${slot.locked ? ICONS.lock : ICONS.unlock}</button>`
                }
                <button type="button" class="cap-tool ${slot.isSecret ? "cap-tool--active" : ""}" data-tool="shield" data-idx="${idx}" title="${slot.isSecret ? "Mark as non-secret" : "Shield as secret"}">${ICONS.shield}</button>
                <button type="button" class="cap-tool cap-tool--danger" data-tool="clear" data-idx="${idx}" title="${slot.isSecret ? "Burn secret now" : "Clear slot"}">${slot.isSecret ? ICONS.flame : ICONS.trash}</button>
              </div>
            </div>
          </div>
          <div class="keycap-body ${slot.isSecret ? "keycap-body--secret" : ""}">${esc(slot.preview)}</div>
          ${
            slot.isSecret
              ? `<div class="burn-fuse"><div class="burn-fuse-fill" data-slot-fuse="${idx}" style="transform:scaleX(${ratio.toFixed(4)})"></div></div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  const queueHtml =
    snap.queue.length === 0
      ? `<span class="zipper-empty">Queue empty &mdash; press ⇧Q to enqueue staged clipboard</span>`
      : snap.queue
          .slice(0, 8)
          .map(
            (q, i) =>
              `<span class="zipper-chip ${i === 0 ? "zipper-chip--head" : ""} ${q.isSecret ? "zipper-chip--secret" : ""}" title="${esc(q.preview)}"><span class="zipper-chip-dot"></span><span class="zipper-chip-text">#${i + 1} ${esc(q.preview)}</span></span>`,
          )
          .join("");

  const primaryIdx = TRANSFORM_MODES.indexOf(activeTransform);
  const isExtended = primaryIdx < 0;
  const dialBtns = TRANSFORM_MODES.map(
    (m) =>
      `<button type="button" class="dial-btn ${m === activeTransform ? "dial-btn--active" : ""}" data-dial-mode="${m}">${m}</button>`,
  ).join("");
  const extBtns = EXTENDED_TRANSFORM_MODES.map(
    (m) =>
      `<button type="button" class="ext-chip ${m === activeTransform ? "ext-chip--active" : ""}" data-ext-mode="${m}">${m}</button>`,
  ).join("");

  return `
    <div class="layer layer--expanded">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip ${stashArmed ? "mode-chip--stash" : ""}">
            <span class="status-dot ${stashArmed ? "status-dot--amber" : ""}"></span>
            ${stashArmed ? "STASH · 1–9" : "SWITCHBOARD"}
          </span>
          <span class="cap-status">${capLabel}</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="mini-action" data-action="open-palette" title="Command Palette (Ctrl/Cmd+K)">⌘K</button>
          <button type="button" class="mini-action" data-action="open-history" title="Searchable History">${ICONS.history} ${snap.history.length}</button>
          <button type="button" class="mini-action ${stashArmed ? "mini-action--active" : ""}" data-action="arm-stash" title="Toggle Stash Mode (S)">Stash</button>
          <button type="button" class="icon-btn" data-action="toggle-theme" title="Toggle theme">${snap.settings.theme === "dark" ? ICONS.sun : ICONS.moon}</button>
          <button type="button" class="icon-btn" data-action="open-settings" title="Settings">${ICONS.gear}</button>
          <button type="button" class="icon-btn" data-action="collapse" title="Collapse (Esc)">${ICONS.collapse}</button>
        </div>
      </div>

      <div class="staged-bar">
        <span class="staged-label">STAGED</span>
        <span class="${stagedClass}">${stagedPreview}</span>
        <button type="button" class="mini-action" data-action="refresh-staged" title="Read OS Clipboard">${ICONS.refresh}</button>
        <button type="button" class="mini-action mini-action--sage" data-action="enqueue-staged" ${!staged || staged.emptyReason ? "disabled" : ""}>+Q</button>
      </div>

      <div class="keycap-grid">${capsHtml}</div>

      <div class="inspector">
        <span class="inspector-tag" data-inspector-tag>S${focusedSlot + 1} · ${activeTransform}</span>
        <span class="inspector-code" data-inspector-code>Hover or select a keycap to inspect transform output.</span>
      </div>

      <div class="zipper-strip">
        <span class="zipper-label">ZIPPER ${snap.queue.length}</span>
        <div class="zipper-chips">${queueHtml}</div>
        <button type="button" class="mini-action mini-action--sage" data-action="pop-zipper" ${snap.queue.length === 0 ? "disabled" : ""}>Pop (Q)</button>
        <button type="button" class="mini-action" data-action="clear-zipper" ${snap.queue.length === 0 ? "disabled" : ""}>Clear</button>
      </div>

      ${moreTransformsOpen ? `<div class="ext-dial-row">${extBtns}</div>` : ""}

      <div class="dial-bar">
        <div class="dial-track ${isExtended ? "dial-track--ext" : ""}" data-dial-track style="--dial-idx:${Math.max(0, primaryIdx)}">
          <span class="dial-thumb"></span>
          ${dialBtns}
        </div>
        <button
          type="button"
          class="more-dial-btn ${isExtended || moreTransformsOpen ? "more-dial-btn--active" : ""}"
          data-action="toggle-more-transforms"
          title="Extended transforms: FMT, ZOD, YAML, B64, URL"
        >${isExtended ? activeTransform : "+5"}</button>
      </div>
    </div>
  `;
}

function renderHistoryLayer(snap: DeckSnapshot): string {
  const q = historyQuery.trim().toLowerCase();
  const filtered: QueueItemView[] = snap.history.filter((item) => {
    if (historyFilter !== "ALL" && item.kind !== historyFilter) return false;
    if (!q) return true;
    return `${item.kind} ${item.preview} ${item.secretType ?? ""}`.toLowerCase().includes(q);
  });

  const filterHtml = HISTORY_FILTERS.map(
    (f) =>
      `<button type="button" class="filter-chip ${historyFilter === f ? "filter-chip--active" : ""}" data-hist-filter="${f}">${f}</button>`,
  ).join("");

  const rowsHtml =
    filtered.length === 0
      ? `<div class="empty-panel">No history entries match your filter.</div>`
      : filtered
          .map(
            (h) => `
              <div class="list-row">
                <span class="${badgeClassForKind(h.isSecret ? "SECRET" : h.kind)} list-kind">${h.isSecret ? "SECRET" : h.kind}</span>
                <span class="list-preview ${h.isSecret ? "list-preview--secret" : ""}" title="${esc(h.preview)}">${esc(h.preview.replace(/\r?\n/g, " "))}</span>
                <div class="list-actions">
                  <button type="button" class="cap-tool" data-hist-paste="${h.id}" title="Paste item">${ICONS.paste}</button>
                  <button type="button" class="cap-tool" data-hist-pin="${h.id}" title="Pin to slot">${ICONS.pin}</button>
                  <button type="button" class="cap-tool cap-tool--danger" data-hist-del="${h.id}" title="Delete">${ICONS.trash}</button>
                </div>
              </div>
            `,
          )
          .join("");

  return `
    <div class="layer layer--history">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">HISTORY · ${snap.history.length}</span>
          <span class="cap-status">Secrets stay RAM-only</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="back-to-deck">Back</button>
        </div>
      </div>

      <div class="search-well">
        <span class="search-icon">${ICONS.search}</span>
        <input id="history-search" class="search-input" type="text" value="${esc(historyQuery)}" placeholder="Search clipboard history…" />
      </div>

      <div class="filter-row">${filterHtml}</div>

      <div class="scroll-list">${rowsHtml}</div>

      <div class="settings-footer">
        <span class="cap-status">${filtered.length} shown · max 40</span>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn-danger-ghost" data-action="burn-all" ${snap.secretCount === 0 ? "disabled" : ""}>Burn Secrets (${snap.secretCount})</button>
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="clear-history" ${snap.history.length === 0 ? "disabled" : ""}>Clear All</button>
        </div>
      </div>
    </div>
  `;
}

function renderPaletteLayer(): string {
  const items = buildPaletteItems();
  if (paletteCursor >= items.length) paletteCursor = Math.max(0, items.length - 1);

  const rowsHtml =
    items.length === 0
      ? `<div class="empty-panel">No matching actions, transforms, or clips.</div>`
      : items
          .map(
            (item, idx) => `
              <button type="button" class="palette-row ${idx === paletteCursor ? "palette-row--active" : ""}" data-palette-idx="${idx}">
                <span class="palette-group palette-group--${item.accent ?? "neutral"}">${item.group}</span>
                <span class="palette-text">
                  <span class="palette-title">${esc(item.title)}</span>
                  <span class="palette-sub">${esc(item.subtitle)}</span>
                </span>
              </button>
            `,
          )
          .join("");

  return `
    <div class="layer layer--palette">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">COMMAND PALETTE</span>
          <span class="cap-status">↑↓ Enter · Esc</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="back-to-deck">Back</button>
        </div>
      </div>

      <div class="search-well">
        <span class="search-icon">${ICONS.search}</span>
        <input id="palette-input" class="search-input" type="text" value="${esc(paletteQuery)}" placeholder="Type a command, transform (zod, yaml, b64…), slot, or clip…" />
      </div>

      <div class="scroll-list" id="palette-list">${rowsHtml}</div>
    </div>
  `;
}

function renderSettingsLayer(snap: DeckSnapshot): string {
  const draft = settingsDraft ?? snap.settings;
  const toggleStatus = snap.shortcuts.find((s) => s.id === "toggle");
  const popStatus = snap.shortcuts.find((s) => s.id === "pop");

  return `
    <div class="layer layer--settings">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">SETTINGS</span>
          <span class="cap-status">${esc(snap.pasteCapability.platform)}</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="icon-btn" data-action="back-to-deck" title="Back (Esc)">${ICONS.collapse}</button>
        </div>
      </div>

      <div class="settings-grid">
        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Toggle Switchboard Chord</span>
            <span class="shortcut-status-line ${toggleStatus?.registered ? "" : "shortcut-status-line--err"}">
              ${toggleStatus?.registered ? "Registered globally" : esc(toggleStatus?.error ?? "Not registered")}
            </span>
          </div>
          <input id="set-toggle-chord" class="setting-input" type="text" value="${esc(draft.toggleChord)}" />
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Headless Zipper Pop Chord</span>
            <span class="shortcut-status-line ${popStatus?.registered ? "" : "shortcut-status-line--err"}">
              ${popStatus?.registered ? "Registered globally" : esc(popStatus?.error ?? "Not registered")}
            </span>
          </div>
          <input id="set-pop-chord" class="setting-input" type="text" value="${esc(draft.popChord)}" />
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Secret Auto-Burn TTL</span>
            <span class="setting-desc">Best-effort RAM expiration for detected secrets (30s&ndash;3600s)</span>
          </div>
          <div class="setting-range-wrap">
            <input id="set-ttl" class="setting-range" type="range" min="30" max="3600" step="30" value="${draft.secretTtlSeconds}" />
            <span class="setting-val" id="set-ttl-val">${draft.secretTtlSeconds}s</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Synthetic Auto-Paste</span>
            <span class="setting-desc">${esc(snap.pasteCapability.reason ?? "Writes clipboard, hides HUD, sends Ctrl/Cmd+V")}</span>
          </div>
          <button type="button" id="set-autopaste" class="switch-btn ${draft.autoPaste ? "switch-btn--on" : ""}">
            ${draft.autoPaste ? "ON" : "OFF"}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Focus Restore Delay</span>
            <span class="setting-desc">Wait after hide before injecting paste chord</span>
          </div>
          <div class="setting-range-wrap">
            <input id="set-delay" class="setting-range" type="range" min="20" max="500" step="10" value="${draft.pasteDelayMs}" />
            <span class="setting-val" id="set-delay-val">${draft.pasteDelayMs}ms</span>
          </div>
        </div>
      </div>

      <div class="settings-error">${esc(settingsError)}</div>

      <div class="settings-footer">
        <button type="button" class="btn-danger-ghost" data-action="burn-all" ${snap.secretCount === 0 ? "disabled" : ""}>Burn All Secrets (${snap.secretCount})</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn-ghost" data-action="back-to-deck">Cancel</button>
          <button type="button" class="btn-primary" id="set-save">Save Settings</button>
        </div>
      </div>
    </div>
  `;
}

function render(): void {
  if (!snapshot) return;
  islandEl.innerHTML = [
    renderCompactLayer(snapshot),
    renderToastLayer(),
    renderExpandedLayer(snapshot),
    renderHistoryLayer(snapshot),
    renderPaletteLayer(),
    renderSettingsLayer(snapshot),
  ].join("");

  bindEvents();
  if (islandState === "expanded") {
    updateInspectorDom();
    if (editingLabelSlot !== null) {
      const inp = islandEl.querySelector<HTMLInputElement>(`[data-label-input="${editingLabelSlot}"]`);
      inp?.focus();
      inp?.select();
    }
  }
}

function bindEvents(): void {
  islandEl.querySelectorAll<HTMLElement>("[data-action]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const action = el.dataset.action;
      if (action === "expand-island") {
        if (toastTimer !== null) window.clearTimeout(toastTimer);
        activeToast = null;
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
      }
    });
  });

  // Keycap grid click / hover / focus
  islandEl.querySelectorAll<HTMLElement>("[data-slot]").forEach((cap) => {
    const idx = Number(cap.dataset.slot);
    const selectFocus = () => {
      if (editingLabelSlot !== null) return;
      if (focusedSlot !== idx) {
        focusedSlot = idx;
        islandEl.querySelectorAll(".keycap--focused").forEach((el) => el.classList.remove("keycap--focused"));
        cap.classList.add("keycap--focused");
        void refreshInspector();
      }
    };
    cap.addEventListener("mouseenter", selectFocus);
    cap.addEventListener("focus", selectFocus);
    cap.addEventListener("click", async () => {
      if (editingLabelSlot === idx) return;
      focusedSlot = idx;
      if (stashArmed) {
        await handleStashSlot(idx);
      } else {
        await handlePasteSlot(idx);
      }
    });
  });

  // Inline slot label editor
  islandEl.querySelectorAll<HTMLInputElement>("[data-label-input]").forEach((inp) => {
    const idx = Number(inp.dataset.labelInput);
    const save = async () => {
      const val = inp.value;
      editingLabelSlot = null;
      try {
        snapshot = await bridge.setSlotLabel(idx, val || null);
      } catch (err) {
        showToast({ kind: "warn", title: "Label failed", detail: String(err) });
      }
      render();
    };
    inp.addEventListener("click", (e) => e.stopPropagation());
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        void save();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        editingLabelSlot = null;
        render();
      }
    });
    inp.addEventListener("blur", () => {
      if (editingLabelSlot === idx) void save();
    });
  });

  // Micro keycap tools
  islandEl.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.idx);
      const tool = btn.dataset.tool;
      if (tool === "label") {
        editingLabelSlot = idx;
        render();
      }
      if (tool === "lock") await handleToggleLock(idx);
      if (tool === "shield") await handleToggleSecret(idx);
      if (tool === "clear") await handleClearOrBurnSlot(idx);
    });
  });

  // Primary & Extended Transform Dial buttons
  islandEl.querySelectorAll<HTMLButtonElement>("[data-dial-mode]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      void setTransformMode(btn.dataset.dialMode as TransformMode);
    });
  });
  islandEl.querySelectorAll<HTMLButtonElement>("[data-ext-mode]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      void setTransformMode(btn.dataset.extMode as TransformMode);
    });
  });

  // History view events
  if (islandState === "history") {
    const search = islandEl.querySelector<HTMLInputElement>("#history-search");
    search?.addEventListener("input", () => {
      historyQuery = search.value;
      const caret = search.selectionStart ?? historyQuery.length;
      render();
      const nextInput = islandEl.querySelector<HTMLInputElement>("#history-search");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(caret, caret);
      }
    });
    islandEl.querySelectorAll<HTMLButtonElement>("[data-hist-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        historyFilter = btn.dataset.histFilter as "ALL" | ContentKind;
        render();
      });
    });
    islandEl.querySelectorAll<HTMLButtonElement>("[data-hist-paste]").forEach((btn) => {
      btn.addEventListener("click", () => void handlePasteHistoryItem(Number(btn.dataset.histPaste)));
    });
    islandEl.querySelectorAll<HTMLButtonElement>("[data-hist-pin]").forEach((btn) => {
      btn.addEventListener("click", () => void handlePinHistoryItem(Number(btn.dataset.histPin)));
    });
    islandEl.querySelectorAll<HTMLButtonElement>("[data-hist-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        snapshot = await bridge.deleteHistoryItem(Number(btn.dataset.histDel));
        render();
        syncBurnTicker();
      });
    });
  }

  // Command Palette events
  if (islandState === "palette") {
    const inp = islandEl.querySelector<HTMLInputElement>("#palette-input");
    inp?.addEventListener("input", () => {
      paletteQuery = inp.value;
      paletteCursor = 0;
      const caret = inp.selectionStart ?? paletteQuery.length;
      render();
      const nextInput = islandEl.querySelector<HTMLInputElement>("#palette-input");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(caret, caret);
      }
    });
    inp?.addEventListener("keydown", (e) => {
      const items = buildPaletteItems();
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (items.length) paletteCursor = (paletteCursor + 1) % items.length;
        islandEl.querySelectorAll(".palette-row").forEach((r, i) => r.classList.toggle("palette-row--active", i === paletteCursor));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (items.length) paletteCursor = (paletteCursor - 1 + items.length) % items.length;
        islandEl.querySelectorAll(".palette-row").forEach((r, i) => r.classList.toggle("palette-row--active", i === paletteCursor));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = items[paletteCursor];
        if (item) void item.run();
      }
    });
    islandEl.querySelectorAll<HTMLButtonElement>("[data-palette-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const items = buildPaletteItems();
        const item = items[Number(btn.dataset.paletteIdx)];
        if (item) void item.run();
      });
    });
  }

  // Settings controls
  if (islandState === "settings" && settingsDraft) {
    const ttlInput = islandEl.querySelector<HTMLInputElement>("#set-ttl");
    const ttlVal = islandEl.querySelector<HTMLElement>("#set-ttl-val");
    const delayInput = islandEl.querySelector<HTMLInputElement>("#set-delay");
    const delayVal = islandEl.querySelector<HTMLElement>("#set-delay-val");
    const autoBtn = islandEl.querySelector<HTMLButtonElement>("#set-autopaste");
    const toggleInput = islandEl.querySelector<HTMLInputElement>("#set-toggle-chord");
    const popInput = islandEl.querySelector<HTMLInputElement>("#set-pop-chord");
    const saveBtn = islandEl.querySelector<HTMLButtonElement>("#set-save");

    ttlInput?.addEventListener("input", () => {
      if (!settingsDraft) return;
      settingsDraft.secretTtlSeconds = Number(ttlInput.value);
      if (ttlVal) ttlVal.textContent = `${ttlInput.value}s`;
    });
    delayInput?.addEventListener("input", () => {
      if (!settingsDraft) return;
      settingsDraft.pasteDelayMs = Number(delayInput.value);
      if (delayVal) delayVal.textContent = `${delayInput.value}ms`;
    });
    toggleInput?.addEventListener("input", () => {
      if (settingsDraft) settingsDraft.toggleChord = toggleInput.value;
    });
    popInput?.addEventListener("input", () => {
      if (settingsDraft) settingsDraft.popChord = popInput.value;
    });
    autoBtn?.addEventListener("click", () => {
      if (!settingsDraft) return;
      settingsDraft.autoPaste = !settingsDraft.autoPaste;
      autoBtn.classList.toggle("switch-btn--on", settingsDraft.autoPaste);
      autoBtn.textContent = settingsDraft.autoPaste ? "ON" : "OFF";
    });
    saveBtn?.addEventListener("click", async () => {
      if (!settingsDraft) return;
      try {
        snapshot = await bridge.updateSettings(settingsDraft);
        settingsError = "";
        setIslandState("expanded");
        showToast({ kind: "stash", title: "Settings saved", detail: "Global bindings synced" });
      } catch (err) {
        settingsError = String(err);
        render();
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Keyboard Engine with Input & Modal Focus Guards
// ---------------------------------------------------------------------------

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

window.addEventListener("keydown", async (e: KeyboardEvent) => {
  // Command Palette shortcut works from any open state
  if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    if (islandState === "palette") {
      setIslandState("expanded");
    } else {
      setIslandState("palette");
    }
    return;
  }

  if (e.key === "Escape") {
    if (editingLabelSlot !== null) {
      e.preventDefault();
      editingLabelSlot = null;
      render();
      return;
    }
    if (islandState === "settings" || islandState === "history" || islandState === "palette") {
      e.preventDefault();
      setIslandState("expanded");
    } else if (islandState === "expanded") {
      e.preventDefault();
      if (stashArmed) {
        stashArmed = false;
        render();
      } else {
        setIslandState("compact");
        if (inTauri) await bridge.collapseIsland();
      }
    }
    return;
  }

  if (
    islandState !== "expanded" ||
    editingLabelSlot !== null ||
    isTypingTarget(e.target)
  ) {
    return;
  }

  if (e.key === "Tab") {
    e.preventDefault();
    const list = moreTransformsOpen ? ALL_TRANSFORM_MODES : TRANSFORM_MODES;
    const cur = Math.max(0, list.indexOf(activeTransform));
    const delta = e.shiftKey ? -1 : 1;
    const next = list[(cur + delta + list.length) % list.length];
    await setTransformMode(next);
    return;
  }

  if (/^[1-9]$/.test(e.key) || /^Numpad[1-9]$/.test(e.code)) {
    e.preventDefault();
    const digit = e.code.startsWith("Numpad") ? Number(e.code.slice(6)) : Number(e.key);
    const idx = digit - 1;
    if (e.shiftKey || stashArmed) {
      await handleStashSlot(idx);
    } else {
      await handlePasteSlot(idx);
    }
    return;
  }

  if (e.key === "q" || e.key === "Q") {
    e.preventDefault();
    if (e.shiftKey) {
      await handleEnqueueStaged();
    } else {
      await handlePopZipper();
    }
    return;
  }

  if (e.key === "s" || e.key === "S") {
    e.preventDefault();
    stashArmed = !stashArmed;
    render();
    return;
  }

  if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    const row = Math.floor(focusedSlot / 3);
    const col = focusedSlot % 3;
    const nextRow =
      e.key === "ArrowDown" ? (row + 1) % 3 : e.key === "ArrowUp" ? (row + 2) % 3 : row;
    const nextCol =
      e.key === "ArrowRight" ? (col + 1) % 3 : e.key === "ArrowLeft" ? (col + 2) % 3 : col;
    focusedSlot = nextRow * 3 + nextCol;
    islandEl.querySelectorAll(".keycap--focused").forEach((el) => el.classList.remove("keycap--focused"));
    islandEl.querySelector(`[data-slot="${focusedSlot}"]`)?.classList.add("keycap--focused");
    await refreshInspector();
    return;
  }

  if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    if (stashArmed) {
      await handleStashSlot(focusedSlot);
    } else {
      await handlePasteSlot(focusedSlot);
    }
  }
});

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

async function init(): Promise<void> {
  [snapshot, transformRegistry] = await Promise.all([
    bridge.getSnapshot(),
    bridge.getTransforms(),
  ]);
  applyTheme(snapshot.settings.theme);

  await bridge.onDeckUpdated((next) => {
    snapshot = next;
    applyTheme(next.settings.theme);
    render();
    syncBurnTicker();
  });

  await bridge.onHudMode((mode) => {
    if (mode === "expanded") {
      setIslandState("expanded", { resetDial: true });
    } else if (mode === "settings") {
      setIslandState("settings");
    } else {
      setIslandState("compact");
    }
  });

  await bridge.onToast((toast) => {
    showToast(toast);
  });

  if (!inTauri) {
    playground = createPlayground({
      onToggleIsland: () => {
        if (isPanelOpen(islandState)) {
          setIslandState("compact");
        } else {
          setIslandState("expanded", { resetDial: true });
        }
      },
      onStageSample: async (label, content) => {
        if (!bridge.stageDemoClipboard) return;
        snapshot = await bridge.stageDemoClipboard(content);
        if (islandState !== "expanded") {
          setIslandState("expanded", { resetDial: true });
        } else {
          render();
        }
        showToast({
          kind: "stash",
          title: `Staged: ${label}`,
          detail: "Click any slot or press Shift+1–9",
        });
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
}

void init();
