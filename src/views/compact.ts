import { ICONS } from "../icons";
import { esc, formatCountdown } from "../state";
import type { DeckSnapshot, ToastEventPayload } from "../types";

export function renderCompactLayer(snap: DeckSnapshot): string {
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
      ? `<span class="pill-badge pill-badge--secret" data-pill-secret>${ICONS.shield}<span>${formatCountdown(snap.nextExpiryMs - Date.now())}</span></span>`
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

export function renderToastLayer(activeToast: ToastEventPayload | null): string {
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
