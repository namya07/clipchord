import { createBridge, isTauriRuntime } from "./bridge";
import { createPlayground, type PlaygroundController } from "./playground";
import "./styles.css";
import {
  TRANSFORM_MODES,
  type AppSettings,
  type DeckSnapshot,
  type IslandState,
  type ToastEventPayload,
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
  gear: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
  sun: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  collapse: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>`,
  refresh: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
  zipper: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>`,
  warn: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>`,
};

// Application State
let snapshot: DeckSnapshot | null = null;
let islandState: IslandState = "compact";
let activeTransform: TransformMode = "RAW";
let focusedSlot = 0;
let stashArmed = false;
let currentPreview: TransformResult | null = null;
let activeToast: ToastEventPayload | null = null;
let toastTimer: number | null = null;
let burnTimerId: number | null = null;
let settingsDraft: AppSettings | null = null;
let settingsError = "";
let burningSlotIndex: number | null = null;
let previewSeq = 0;

let playground: PlaygroundController | null = null;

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

function setIslandState(next: IslandState, opts?: { resetDial?: boolean }): void {
  const wasClosed = islandState === "compact" || islandState === "toast";
  islandState = next;
  islandEl.className = `island island--${next}`;
  islandEl.dataset.state = next;
  document.body.classList.toggle("is-island-open", next === "expanded" || next === "settings");

  if (next === "expanded" && (wasClosed || opts?.resetDial)) {
    activeTransform = "RAW";
    stashArmed = false;
    void refreshInspector();
  }
  if (next === "settings" && snapshot) {
    settingsDraft = { ...snapshot.settings };
    settingsError = "";
  }
  render();
  syncBurnTicker();
}

function showToast(payload: ToastEventPayload, durationMs = 1900): void {
  activeToast = payload;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  if (islandState === "compact" || islandState === "toast") {
    setIslandState("toast");
    toastTimer = window.setTimeout(() => {
      if (islandState === "toast") {
        setIslandState("compact");
      }
      activeToast = null;
    }, durationMs);
  } else {
    render();
    toastTimer = window.setTimeout(() => {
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
    codeEl.textContent = "Empty slot — press Shift+" + (focusedSlot + 1) + " to stash staged clipboard.";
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
  const warn = currentPreview?.warning ? `  ⚠ ${currentPreview.warning}` : "";
  codeEl.textContent = `${oneLine}${warn}`;
}

function updateBurnCountdowns(): void {
  if (!snapshot) return;
  const now = Date.now();

  // Compact pill countdown badge
  const pillSecret = islandEl.querySelector<HTMLElement>("[data-pill-secret]");
  if (pillSecret && snapshot.nextExpiryMs) {
    pillSecret.textContent = formatCountdown(snapshot.nextExpiryMs - now);
  }

  // Individual keycap burn countdowns & fuse progress bars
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

  const capEl = islandEl.querySelector<HTMLElement>(`[data-slot="${index}"]`);
  capEl?.classList.add("keycap--pressed");

  try {
    const outcome = await bridge.pasteSlot(index, activeTransform);
    snapshot = outcome.snapshot;
    if (outcome.previewOutput && playground) {
      playground.receivePaste(outcome.previewOutput, `Slot ${index + 1}`, outcome.transformUsed);
    }
    const modeLabel = outcome.transformFallback
      ? `RAW fallback`
      : outcome.transformUsed;
    const deliveryLabel =
      outcome.delivery === "autoPasted" ? "Auto-pasted" : "Copied to clipboard";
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
    await new Promise((r) => window.setTimeout(r, 300));
  }
  try {
    snapshot = await bridge.clearSlot(index);
    burningSlotIndex = null;
    await refreshInspector();
    render();
    syncBurnTicker();
    if (wasSecret) {
      showToast({
        kind: "burn",
        title: `Slot ${index + 1} burned`,
        detail: "Zeroized from RAM & clipboard",
      });
    }
  } catch (err) {
    burningSlotIndex = null;
    showToast({ kind: "warn", title: "Clear failed", detail: String(err) });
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
  const track = islandEl.querySelector<HTMLElement>("[data-dial-track]");
  if (track) {
    track.style.setProperty("--dial-idx", String(TRANSFORM_MODES.indexOf(mode)));
  }
  islandEl.querySelectorAll<HTMLButtonElement>("[data-dial-mode]").forEach((btn) => {
    btn.classList.toggle("dial-btn--active", btn.dataset.dialMode === mode);
  });
  await refreshInspector();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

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
      const badgeClass = slot.isSecret
        ? "keycap-badge keycap-badge--secret"
        : slot.kind === "JSON"
          ? "keycap-badge keycap-badge--json"
          : slot.kind === "CODE"
            ? "keycap-badge keycap-badge--code"
            : slot.kind === "URL"
              ? "keycap-badge keycap-badge--url"
              : "keycap-badge";

      return `
        <div
          class="keycap ${isFocused ? "keycap--focused" : ""} ${isBurning ? "keycap--burning" : ""} ${stashArmed ? "keycap--stash-target" : ""}"
          data-slot="${idx}"
          style="--cap-i:${idx}"
          role="button"
          tabindex="0"
          aria-label="Slot ${num} ${slot.kind}"
        >
          <div class="keycap-top">
            <div class="keycap-legend-wrap">
              <span class="keycap-legend">${num}</span>
              <span class="${badgeClass}">${slot.isSecret ? "SECRET" : slot.kind}</span>
            </div>
            <div class="keycap-right">
              <span class="keycap-telemetry">
                ${slot.isSecret ? `<span class="keycap-ttl" data-slot-ttl="${idx}">${formatCountdown(remMs)}</span>` : ""}
                <span class="${ledClass}"></span>
              </span>
              <div class="keycap-actions">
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

  const dialIdx = Math.max(0, TRANSFORM_MODES.indexOf(activeTransform));
  const dialBtns = TRANSFORM_MODES.map(
    (m) =>
      `<button type="button" class="dial-btn ${m === activeTransform ? "dial-btn--active" : ""}" data-dial-mode="${m}">${m}</button>`,
  ).join("");

  return `
    <div class="layer layer--expanded">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip ${stashArmed ? "mode-chip--stash" : ""}">
            <span class="status-dot ${stashArmed ? "status-dot--amber" : ""}"></span>
            ${stashArmed ? "STASH · PRESS 1–9" : "SWITCHBOARD"}
          </span>
          <span class="cap-status">${capLabel}</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="mini-action mini-action--amber ${stashArmed ? "mini-action--active" : ""}" data-action="arm-stash" title="Toggle Stash Mode (S)">Stash (S)</button>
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

      <div class="dial-bar">
        <div class="dial-track" data-dial-track style="--dial-idx:${dialIdx}">
          <span class="dial-thumb"></span>
          ${dialBtns}
        </div>
        <span class="dial-hint"><span class="kbd">Tab</span> dial</span>
      </div>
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
            <span class="setting-desc">RAM-only expiration for detected secrets (30s&ndash;3600s)</span>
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
        <button type="button" class="btn-ghost" data-action="back-to-deck">Cancel</button>
        <button type="button" class="btn-primary" id="set-save">Save Settings</button>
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
    renderSettingsLayer(snapshot),
  ].join("");

  bindEvents();
  if (islandState === "expanded") {
    updateInspectorDom();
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
      } else if (action === "back-to-deck") {
        setIslandState("expanded");
      } else if (action === "toggle-theme") {
        await handleToggleTheme();
      } else if (action === "arm-stash") {
        stashArmed = !stashArmed;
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
      }
    });
  });

  // Keycap grid click / hover / focus
  islandEl.querySelectorAll<HTMLElement>("[data-slot]").forEach((cap) => {
    const idx = Number(cap.dataset.slot);
    const selectFocus = () => {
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
      focusedSlot = idx;
      if (stashArmed) {
        await handleStashSlot(idx);
      } else {
        await handlePasteSlot(idx);
      }
    });
  });

  // Micro keycap tools (stop propagation so paste never fires)
  islandEl.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.idx);
      const tool = btn.dataset.tool;
      if (tool === "lock") await handleToggleLock(idx);
      if (tool === "shield") await handleToggleSecret(idx);
      if (tool === "clear") await handleClearOrBurnSlot(idx);
    });
  });

  // Transform Dial buttons
  islandEl.querySelectorAll<HTMLButtonElement>("[data-dial-mode]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const mode = btn.dataset.dialMode as TransformMode;
      void setTransformMode(mode);
    });
  });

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
// Keyboard Engine with Input & Settings Focus Guards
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
  if (e.key === "Escape") {
    if (islandState === "settings") {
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

  // Stand down completely while Settings is open or user types inside an input/textarea.
  if (islandState === "settings" || isTypingTarget(e.target)) {
    return;
  }

  if (islandState !== "expanded") {
    return;
  }

  if (e.key === "Tab") {
    e.preventDefault();
    const cur = TRANSFORM_MODES.indexOf(activeTransform);
    const delta = e.shiftKey ? -1 : 1;
    const next = TRANSFORM_MODES[(cur + delta + TRANSFORM_MODES.length) % TRANSFORM_MODES.length];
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
  snapshot = await bridge.getSnapshot();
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
        if (islandState === "expanded" || islandState === "settings") {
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
