import { ICONS } from "./icons";
import { esc } from "./state";
import type { IslandState, ToastEventPayload } from "./types";

export interface ToastController {
  getActive: () => ToastEventPayload | null;
  show: (payload: ToastEventPayload, durationMs?: number) => void;
  clear: () => void;
  hideInline: () => void;
}

export function createToastController(opts: {
  getIslandState: () => IslandState;
  setIslandState: (next: IslandState) => void;
  inlineEl: HTMLElement | null;
}): ToastController {
  let activeToast: ToastEventPayload | null = null;
  let toastTimer: number | null = null;

  const hideInline = () => {
    const el = opts.inlineEl;
    if (!el) return;
    el.classList.remove("inline-toast--visible");
    el.hidden = true;
  };

  const showInline = (payload: ToastEventPayload) => {
    const el = opts.inlineEl;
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
  };

  return {
    getActive: () => activeToast,
    hideInline,
    clear: () => {
      if (toastTimer !== null) {
        window.clearTimeout(toastTimer);
        toastTimer = null;
      }
      activeToast = null;
      hideInline();
    },
    show: (payload, durationMs = 2200) => {
      activeToast = payload;
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      const state = opts.getIslandState();
      if (state === "compact" || state === "toast") {
        hideInline();
        opts.setIslandState("toast");
        toastTimer = window.setTimeout(() => {
          if (opts.getIslandState() === "toast") {
            opts.setIslandState("compact");
          }
          activeToast = null;
        }, durationMs);
      } else {
        showInline(payload);
        toastTimer = window.setTimeout(() => {
          hideInline();
          activeToast = null;
        }, durationMs);
      }
    },
  };
}
