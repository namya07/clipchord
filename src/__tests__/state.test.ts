import { describe, expect, it, vi } from "vitest";
import { createBrowserBridge } from "../bridge/browser";
import {
  buildPaletteItems,
  esc,
  filterHistory,
  formatCountdown,
  type PaletteHandlers,
} from "../state";

function noopHandlers(): PaletteHandlers {
  return {
    burnAll: vi.fn(),
    openHistory: vi.fn(),
    toggleTheme: vi.fn(),
    toggleStrictMask: vi.fn(),
    exportDeck: vi.fn(),
    refreshStaged: vi.fn(),
    clearZipper: vi.fn(),
    clearHistory: vi.fn(),
    openSettings: vi.fn(),
    selectTransform: vi.fn(),
    pasteSlot: vi.fn(),
    pasteHistory: vi.fn(),
  };
}

describe("state helpers", () => {
  it("escapes HTML special characters safely", () => {
    expect(esc(`<script>"x" & 'y'</script>`)).toBe(
      "&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;",
    );
  });

  it("formats countdowns cleanly with ceiling and zero floor", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-5000)).toBe("00:00");
    expect(formatCountdown(125_001)).toBe("02:06");
    expect(formatCountdown(60_000)).toBe("01:00");
  });

  it("filters history by kind, query text, and secret type", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const snap = await bridge.getSnapshot();

    expect(filterHistory(snap.history, "", "ALL").length).toBe(snap.history.length);
    expect(filterHistory(snap.history, "docker", "ALL").length).toBe(1);
    expect(filterHistory(snap.history, "", "CMD").every((h) => h.kind === "CMD")).toBe(true);
    expect(filterHistory(snap.history, "stripe", "SECRET").length).toBe(1);
    expect(filterHistory(snap.history, "nonexistent-xyz", "ALL")).toHaveLength(0);
  });

  it("builds searchable palette items including zero-leak mask and export actions", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const [snap, reg] = await Promise.all([bridge.getSnapshot(), bridge.getTransforms()]);
    const handlers = noopHandlers();

    const maskItems = buildPaletteItems(snap, reg, "RAW", "zero-leak", handlers);
    expect(maskItems.some((i) => i.id === "act-strict-mask")).toBe(true);

    const exportItems = buildPaletteItems(snap, reg, "RAW", "export", handlers);
    expect(exportItems.some((i) => i.id === "act-export")).toBe(true);

    const zodItems = buildPaletteItems(snap, reg, "RAW", "zod", handlers);
    expect(zodItems.some((i) => i.id === "tx-ZOD")).toBe(true);

    await zodItems[0].run();
    expect(handlers.selectTransform).toHaveBeenCalledWith("ZOD", false);
  });
});
