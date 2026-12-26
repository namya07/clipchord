import {
  ALL_TRANSFORM_MODES,
  type IslandState,
  TRANSFORM_MODES,
  type TransformMode,
} from "./types";

export interface KeyboardContext {
  getIslandState: () => IslandState;
  getEditingLabelSlot: () => number | null;
  clearEditingLabelSlot: () => void;
  getStashArmed: () => boolean;
  setStashArmed: (armed: boolean) => void;
  getMoreTransformsOpen: () => boolean;
  getActiveTransform: () => TransformMode;
  getFocusedSlot: () => number;
  setFocusedSlot: (slot: number) => void;
  setIslandState: (next: IslandState) => void;
  collapseToCompact: () => Promise<void>;
  setTransformMode: (mode: TransformMode) => Promise<void>;
  handleStashSlot: (index: number) => Promise<void>;
  handlePasteSlot: (index: number) => Promise<void>;
  handleEnqueueStaged: () => Promise<void>;
  handlePopZipper: () => Promise<void>;
  rerender: () => void;
  onFocusSlotChanged: (index: number) => Promise<void>;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

export async function handleAppKeydown(e: KeyboardEvent, ctx: KeyboardContext): Promise<void> {
  if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    if (ctx.getIslandState() === "palette") {
      ctx.setIslandState("expanded");
    } else {
      ctx.setIslandState("palette");
    }
    return;
  }

  if (e.key === "Escape") {
    if (ctx.getEditingLabelSlot() !== null) {
      e.preventDefault();
      ctx.clearEditingLabelSlot();
      ctx.rerender();
      return;
    }
    const state = ctx.getIslandState();
    if (state === "settings" || state === "history" || state === "palette") {
      e.preventDefault();
      ctx.setIslandState("expanded");
    } else if (state === "expanded") {
      e.preventDefault();
      if (ctx.getStashArmed()) {
        ctx.setStashArmed(false);
        ctx.rerender();
      } else {
        await ctx.collapseToCompact();
      }
    }
    return;
  }

  if (
    ctx.getIslandState() !== "expanded" ||
    ctx.getEditingLabelSlot() !== null ||
    isTypingTarget(e.target)
  ) {
    return;
  }

  if (e.key === "Tab") {
    e.preventDefault();
    const list = ctx.getMoreTransformsOpen() ? ALL_TRANSFORM_MODES : TRANSFORM_MODES;
    const cur = Math.max(0, list.indexOf(ctx.getActiveTransform()));
    const delta = e.shiftKey ? -1 : 1;
    const next = list[(cur + delta + list.length) % list.length];
    await ctx.setTransformMode(next);
    return;
  }

  if (/^[1-9]$/.test(e.key) || /^Numpad[1-9]$/.test(e.code)) {
    e.preventDefault();
    const digit = e.code.startsWith("Numpad") ? Number(e.code.slice(6)) : Number(e.key);
    const idx = digit - 1;
    if (e.shiftKey || ctx.getStashArmed()) {
      await ctx.handleStashSlot(idx);
    } else {
      await ctx.handlePasteSlot(idx);
    }
    return;
  }

  if (e.key === "q" || e.key === "Q") {
    e.preventDefault();
    if (e.shiftKey) {
      await ctx.handleEnqueueStaged();
    } else {
      await ctx.handlePopZipper();
    }
    return;
  }

  if (e.key === "s" || e.key === "S") {
    e.preventDefault();
    ctx.setStashArmed(!ctx.getStashArmed());
    ctx.rerender();
    return;
  }

  if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    const cur = ctx.getFocusedSlot();
    const row = Math.floor(cur / 3);
    const col = cur % 3;
    const nextRow =
      e.key === "ArrowDown" ? (row + 1) % 3 : e.key === "ArrowUp" ? (row + 2) % 3 : row;
    const nextCol =
      e.key === "ArrowRight" ? (col + 1) % 3 : e.key === "ArrowLeft" ? (col + 2) % 3 : col;
    const nextIdx = nextRow * 3 + nextCol;
    ctx.setFocusedSlot(nextIdx);
    await ctx.onFocusSlotChanged(nextIdx);
    return;
  }

  if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    if (ctx.getStashArmed()) {
      await ctx.handleStashSlot(ctx.getFocusedSlot());
    } else {
      await ctx.handlePasteSlot(ctx.getFocusedSlot());
    }
  }
}
