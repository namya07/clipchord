import { ICONS } from "../icons";
import { badgeClassForKind, esc, formatCountdown } from "../state";
import {
  type DeckSnapshot,
  EXTENDED_TRANSFORM_MODES,
  TRANSFORM_MODES,
  type TransformMode,
} from "../types";

export interface SwitchboardViewState {
  focusedSlot: number;
  editingLabelSlot: number | null;
  stashArmed: boolean;
  burningSlotIndex: number | null;
  activeTransform: TransformMode;
  moreTransformsOpen: boolean;
}

export function renderExpandedLayer(snap: DeckSnapshot, ui: SwitchboardViewState): string {
  const capLabel =
    snap.pasteCapability.mode === "autoPaste" && snap.settings.autoPaste
      ? "Auto-Paste"
      : "Copy-Only";

  const staged = snap.staged;
  const stagedPreview =
    !staged || staged.emptyReason
      ? esc(staged?.emptyReason ?? "No clipboard snapshot")
      : esc(staged.preview.replace(/\r?\n/g, " "));
  const stagedClass =
    !staged || staged.emptyReason
      ? "staged-preview staged-preview--empty"
      : staged.isSecret
        ? "staged-preview staged-preview--secret"
        : "staged-preview";

  const persistBanner = snap.lastPersistenceError
    ? `
      <div class="persist-banner" role="alert">
        <span class="persist-banner-icon">${ICONS.warn}</span>
        <span class="persist-banner-text" title="${esc(snap.lastPersistenceError)}">${esc(snap.lastPersistenceError)}</span>
        <button type="button" class="mini-action" data-action="retry-persist">Retry</button>
      </div>
    `
    : "";

  const capsHtml = snap.slots
    .map((slot, idx) => {
      const num = idx + 1;
      const isFocused = idx === ui.focusedSlot;
      const isBurning = ui.burningSlotIndex === idx;
      if (!slot) {
        return `
          <div
            class="keycap keycap--empty ${isFocused ? "keycap--focused" : ""} ${ui.stashArmed ? "keycap--stash-target" : ""}"
            data-slot="${idx}"
            style="--cap-i:${idx}"
            role="button"
            tabindex="0"
            aria-label="Slot ${num} empty${ui.stashArmed ? ", click to stash clipboard" : ""}"
          >
            <div class="keycap-top">
              <div class="keycap-legend-wrap">
                <span class="keycap-legend">${num}</span>
                <span class="keycap-badge">EMPTY</span>
              </div>
              <span class="led-dot" aria-hidden="true"></span>
            </div>
            <div class="keycap-body keycap-body--empty">${ui.stashArmed ? "Click to stash" : `+ Stash ⇧${num}`}</div>
          </div>
        `;
      }

      const now = Date.now();
      const remMs = slot.expiresAtMs ? Math.max(0, slot.expiresAtMs - now) : 0;
      const ratio =
        slot.isSecret && slot.ttlSeconds ? Math.min(1, remMs / (slot.ttlSeconds * 1000)) : 0;
      const ledClass = slot.isSecret
        ? "led-dot led-dot--vermilion"
        : slot.locked
          ? "led-dot led-dot--sage"
          : "led-dot led-dot--amber";
      const badgeClass = badgeClassForKind(slot.isSecret ? "SECRET" : slot.kind);
      const legendText = slot.label ?? (slot.isSecret ? "SECRET" : slot.kind);
      const isEditing = ui.editingLabelSlot === idx;
      const originTag = slot.isSecret ? (slot.manualOverride ? "MAN" : "AUTO") : null;
      const stateDesc = slot.isSecret
        ? `secret (${originTag?.toLowerCase()}), expires in ${formatCountdown(remMs)}`
        : slot.locked
          ? "locked"
          : slot.kind.toLowerCase();

      return `
        <div
          class="keycap ${isFocused ? "keycap--focused" : ""} ${isBurning ? "keycap--burning" : ""} ${ui.stashArmed ? "keycap--stash-target" : ""}"
          data-slot="${idx}"
          style="--cap-i:${idx}"
          role="button"
          tabindex="0"
          aria-label="Slot ${num} ${esc(legendText)}, ${stateDesc}"
        >
          <div class="keycap-top">
            <div class="keycap-legend-wrap">
              <span class="keycap-legend">${num}</span>
              ${
                isEditing
                  ? `<input class="label-inline-input" data-label-input="${idx}" type="text" maxlength="20" value="${esc(slot.label ?? "")}" placeholder="${slot.kind}" aria-label="Edit label for slot ${num}" />`
                  : `<span class="${badgeClass} keycap-label-text" title="Click pencil to rename">${esc(legendText)}</span>`
              }
            </div>
            <div class="keycap-right">
              <span class="keycap-telemetry">
                ${
                  slot.isSecret
                    ? `<span class="cap-status-glyph cap-status-glyph--secret" title="${originTag === "MAN" ? "Manually shielded" : "Auto-detected secret"}">${ICONS.shield}</span><span class="keycap-ttl" data-slot-ttl="${idx}">${formatCountdown(remMs)}</span>`
                    : slot.locked
                      ? `<span class="cap-status-glyph cap-status-glyph--locked" title="Slot locked">${ICONS.lock}</span>`
                      : ""
                }
                <span class="${ledClass}" aria-hidden="true"></span>
              </span>
              <div class="keycap-actions">
                <button type="button" class="cap-tool" data-tool="label" data-idx="${idx}" title="Rename slot label" aria-label="Rename slot ${num}">${ICONS.edit}</button>
                ${
                  slot.isSecret
                    ? ""
                    : `<button type="button" class="cap-tool ${slot.locked ? "cap-tool--active" : ""}" data-tool="lock" data-idx="${idx}" title="${slot.locked ? "Unlock slot" : "Lock slot"}" aria-label="${slot.locked ? "Unlock" : "Lock"} slot ${num}" aria-pressed="${slot.locked}">${slot.locked ? ICONS.lock : ICONS.unlock}</button>`
                }
                <button type="button" class="cap-tool ${slot.isSecret ? "cap-tool--active" : ""}" data-tool="shield" data-idx="${idx}" title="${slot.isSecret ? "Mark as non-secret" : "Shield as secret"}" aria-label="${slot.isSecret ? "Unshield" : "Shield"} slot ${num}" aria-pressed="${slot.isSecret}">${ICONS.shield}</button>
                <button type="button" class="cap-tool cap-tool--danger" data-tool="clear" data-idx="${idx}" title="${slot.isSecret ? "Burn secret now" : "Clear slot"}" aria-label="${slot.isSecret ? "Burn secret in" : "Clear"} slot ${num}">${slot.isSecret ? ICONS.flame : ICONS.trash}</button>
              </div>
            </div>
          </div>
          <div class="keycap-body ${slot.isSecret ? "keycap-body--secret" : ""}">${esc(slot.preview)}</div>
          ${
            slot.isSecret
              ? `<div class="burn-fuse" aria-hidden="true"><div class="burn-fuse-fill" data-slot-fuse="${idx}" style="transform:scaleX(${ratio.toFixed(4)})"></div></div>`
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
              `<span class="zipper-chip ${i === 0 ? "zipper-chip--head" : ""} ${q.isSecret ? "zipper-chip--secret" : ""}" title="${esc(q.preview)}"><span class="zipper-chip-dot" aria-hidden="true"></span><span class="zipper-chip-text">#${i + 1} ${esc(q.preview)}</span></span>`,
          )
          .join("");

  const primaryIdx = TRANSFORM_MODES.indexOf(ui.activeTransform);
  const isExtended = primaryIdx < 0;
  const dialBtns = TRANSFORM_MODES.map(
    (m) =>
      `<button type="button" role="tab" aria-selected="${m === ui.activeTransform}" class="dial-btn ${m === ui.activeTransform ? "dial-btn--active" : ""}" data-dial-mode="${m}">${m}</button>`,
  ).join("");
  const extBtns = EXTENDED_TRANSFORM_MODES.map(
    (m) =>
      `<button type="button" role="tab" aria-selected="${m === ui.activeTransform}" class="ext-chip ${m === ui.activeTransform ? "ext-chip--active" : ""}" data-ext-mode="${m}">${m}</button>`,
  ).join("");

  return `
    <div class="layer layer--expanded">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip ${ui.stashArmed ? "mode-chip--stash" : ""}">
            <span class="status-dot ${ui.stashArmed ? "status-dot--amber" : ""}" aria-hidden="true"></span>
            ${ui.stashArmed ? "STASH · 1–9" : "SWITCHBOARD"}
          </span>
          <span class="cap-status">${capLabel}${snap.settings.strictSecretMask ? ` · ${ICONS.eyeOff} Mask` : ""}</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="mini-action" data-action="open-palette" title="Command Palette (Ctrl/Cmd+K)" aria-label="Open Command Palette">⌘K</button>
          <button type="button" class="mini-action mini-action--icon-text" data-action="open-history" title="Searchable History" aria-label="Open History (${snap.history.length} entries)">${ICONS.history}<span>${snap.history.length}</span></button>
          <button type="button" class="mini-action ${ui.stashArmed ? "mini-action--active" : ""}" data-action="arm-stash" title="Toggle Stash Mode (S)" aria-pressed="${ui.stashArmed}">Stash</button>
          <div class="icon-group">
            <button type="button" class="icon-btn icon-btn--bare" data-action="toggle-theme" title="Toggle theme" aria-label="Switch to ${snap.settings.theme === "dark" ? "light" : "dark"} theme">${snap.settings.theme === "dark" ? ICONS.sun : ICONS.moon}</button>
            <button type="button" class="icon-btn icon-btn--bare" data-action="open-settings" title="Settings" aria-label="Open Settings">${ICONS.gear}</button>
            <button type="button" class="icon-btn icon-btn--bare" data-action="collapse" title="Collapse (Esc)" aria-label="Collapse to compact pill">${ICONS.collapse}</button>
          </div>
        </div>
      </div>

      ${persistBanner}

      <div class="staged-bar">
        <span class="staged-label">STAGED</span>
        <span class="${stagedClass}">${stagedPreview}</span>
        <button type="button" class="mini-action" data-action="refresh-staged" title="Read OS Clipboard" aria-label="Refresh staged clipboard">${ICONS.refresh}</button>
        <button type="button" class="mini-action mini-action--sage" data-action="enqueue-staged" ${!staged || staged.emptyReason ? "disabled" : ""} aria-label="Enqueue staged clipboard">+Q</button>
      </div>

      <div class="keycap-grid" role="group" aria-label="Clipboard slots 1 through 9">${capsHtml}</div>

      <div class="inspector">
        <span class="inspector-tag" data-inspector-tag>S${ui.focusedSlot + 1} · ${ui.activeTransform}</span>
        <span class="inspector-code" data-inspector-code>Hover or select a keycap to inspect transform output.</span>
        <button type="button" class="mini-action" data-action="copy-inspector" data-inspector-copy title="Copy transformed output without pasting" aria-label="Copy transformed output">Copy</button>
      </div>

      <div class="zipper-strip">
        <span class="zipper-label">ZIPPER ${snap.queue.length}</span>
        <div class="zipper-chips">${queueHtml}</div>
        <button type="button" class="mini-action mini-action--sage" data-action="pop-zipper" ${snap.queue.length === 0 ? "disabled" : ""}>Pop (Q)</button>
        <button type="button" class="mini-action" data-action="clear-zipper" ${snap.queue.length === 0 ? "disabled" : ""}>Clear</button>
      </div>

      ${ui.moreTransformsOpen ? `<div class="ext-dial-row" role="tablist" aria-label="Extended transforms">${extBtns}</div>` : ""}

      <div class="dial-bar">
        <div class="dial-track ${isExtended ? "dial-track--ext" : ""}" role="tablist" aria-label="Transform dial" data-dial-track style="--dial-idx:${Math.max(0, primaryIdx)}">
          <span class="dial-thumb" aria-hidden="true"></span>
          ${dialBtns}
        </div>
        <button
          type="button"
          class="more-dial-btn ${isExtended || ui.moreTransformsOpen ? "more-dial-btn--active" : ""}"
          data-action="toggle-more-transforms"
          aria-expanded="${ui.moreTransformsOpen}"
          title="Extended transforms: FMT, ZOD, YAML, B64, URL"
        >${isExtended ? ui.activeTransform : "+5"}</button>
      </div>
    </div>
  `;
}
