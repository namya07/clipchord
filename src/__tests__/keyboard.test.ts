import { describe, expect, it, vi } from "vitest";
import { handleAppKeydown, isTypingTarget, type KeyboardContext } from "../keyboard";
import type { IslandState, TransformMode } from "../types";

function makeCtx(overrides?: Partial<KeyboardContext>) {
  let state: IslandState = "expanded";
  let editing: number | null = null;
  let stashArmed = false;
  let moreOpen = false;
  let transform: TransformMode = "RAW";
  let focused = 0;

  const mocks = {
    collapseToCompact: vi.fn(async () => {
      state = "compact";
    }),
    setTransformMode: vi.fn(async (mode: TransformMode) => {
      transform = mode;
    }),
    handleStashSlot: vi.fn(async () => {}),
    handlePasteSlot: vi.fn(async () => {}),
    handleEnqueueStaged: vi.fn(async () => {}),
    handlePopZipper: vi.fn(async () => {}),
    rerender: vi.fn(),
    onFocusSlotChanged: vi.fn(async () => {}),
    setIslandState: vi.fn((next: IslandState) => {
      state = next;
    }),
  };

  const ctx: KeyboardContext = {
    getIslandState: () => state,
    getEditingLabelSlot: () => editing,
    clearEditingLabelSlot: () => {
      editing = null;
    },
    getStashArmed: () => stashArmed,
    setStashArmed: (armed) => {
      stashArmed = armed;
    },
    getMoreTransformsOpen: () => moreOpen,
    getActiveTransform: () => transform,
    getFocusedSlot: () => focused,
    setFocusedSlot: (slot) => {
      focused = slot;
    },
    ...mocks,
    ...overrides,
  };

  return {
    ctx,
    mocks,
    setState: (s: IslandState) => {
      state = s;
    },
    setEditing: (idx: number | null) => {
      editing = idx;
    },
    setMoreOpen: (v: boolean) => {
      moreOpen = v;
    },
    getState: () => state,
    getStash: () => stashArmed,
    getFocused: () => focused,
  };
}

function keyEvent(init: KeyboardEventInit & { target?: EventTarget | null }): KeyboardEvent {
  const ev = new KeyboardEvent("keydown", { cancelable: true, ...init });
  Object.defineProperty(ev, "target", { value: init.target ?? document.body });
  return ev;
}

describe("keyboard engine and focus guards", () => {
  it("guards single-key shortcuts while typing in inputs or textareas", async () => {
    const input = document.createElement("input");
    expect(isTypingTarget(input)).toBe(true);
    const { ctx, mocks } = makeCtx();
    await handleAppKeydown(keyEvent({ key: "1", target: input }), ctx);
    expect(mocks.handlePasteSlot).not.toHaveBeenCalled();
  });

  it("toggles Command Palette on Ctrl+K / Cmd+K", async () => {
    const { ctx, getState } = makeCtx();
    await handleAppKeydown(keyEvent({ key: "k", ctrlKey: true }), ctx);
    expect(getState()).toBe("palette");
    await handleAppKeydown(keyEvent({ key: "K", metaKey: true }), ctx);
    expect(getState()).toBe("expanded");
  });

  it("unwinds Escape cleanly across label edit -> subpanel -> stash -> compact", async () => {
    const harness = makeCtx();
    harness.setEditing(0);
    await handleAppKeydown(keyEvent({ key: "Escape" }), harness.ctx);
    expect(harness.ctx.getEditingLabelSlot()).toBeNull();

    harness.setState("history");
    await handleAppKeydown(keyEvent({ key: "Escape" }), harness.ctx);
    expect(harness.getState()).toBe("expanded");

    harness.ctx.setStashArmed(true);
    await handleAppKeydown(keyEvent({ key: "Escape" }), harness.ctx);
    expect(harness.getStash()).toBe(false);

    await handleAppKeydown(keyEvent({ key: "Escape" }), harness.ctx);
    expect(harness.mocks.collapseToCompact).toHaveBeenCalledOnce();
  });

  it("cycles transforms and navigates 3x3 slot grid with wrap-around", async () => {
    const harness = makeCtx();
    await handleAppKeydown(keyEvent({ key: "Tab" }), harness.ctx);
    expect(harness.mocks.setTransformMode).toHaveBeenLastCalledWith("TS");

    harness.setMoreOpen(true);
    await handleAppKeydown(keyEvent({ key: "Tab", shiftKey: true }), harness.ctx);
    expect(harness.mocks.setTransformMode).toHaveBeenLastCalledWith("RAW");

    await handleAppKeydown(keyEvent({ key: "ArrowLeft" }), harness.ctx);
    expect(harness.getFocused()).toBe(2);
    await handleAppKeydown(keyEvent({ key: "ArrowUp" }), harness.ctx);
    expect(harness.getFocused()).toBe(8);
  });

  it("routes digits, stash chord, and zipper Q/Shift+Q correctly", async () => {
    const harness = makeCtx();
    await handleAppKeydown(keyEvent({ key: "3" }), harness.ctx);
    expect(harness.mocks.handlePasteSlot).toHaveBeenCalledWith(2);

    await handleAppKeydown(keyEvent({ key: "4", shiftKey: true }), harness.ctx);
    expect(harness.mocks.handleStashSlot).toHaveBeenCalledWith(3);

    await handleAppKeydown(keyEvent({ key: "q" }), harness.ctx);
    expect(harness.mocks.handlePopZipper).toHaveBeenCalledOnce();

    await handleAppKeydown(keyEvent({ key: "Q", shiftKey: true }), harness.ctx);
    expect(harness.mocks.handleEnqueueStaged).toHaveBeenCalledOnce();
  });
});
