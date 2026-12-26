import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createBrowserBridge } from "../bridge/browser";

const ROOT = resolve(import.meta.dirname, "..", "..");

describe("offline and IPC wire contract", () => {
  it("contains zero external font or stylesheet URLs in index.html", () => {
    const html = readFileSync(resolve(ROOT, "index.html"), "utf-8");
    const withoutSvgNs = html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "");
    expect(html).not.toMatch(/fonts\.googleapis\.com/i);
    expect(html).not.toMatch(/fonts\.gstatic\.com/i);
    expect(withoutSvgNs).not.toMatch(/https?:\/\//i);
  });

  it("enforces strictly offline CSP in tauri.conf.json", () => {
    const conf = JSON.parse(readFileSync(resolve(ROOT, "src-tauri/tauri.conf.json"), "utf-8")) as {
      version: string;
      app: { security: { csp: string } };
    };
    expect(conf.app.security.csp).not.toMatch(/fonts\.googleapis\.com/i);
    expect(conf.app.security.csp).not.toMatch(/fonts\.gstatic\.com/i);
    expect(conf.app.security.csp).toContain("font-src 'self' data:");
    expect(conf.version).toBe("0.4.0");
  });

  it("exposes expected camelCase DeckSnapshot and AppSettings fields", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const snap = await bridge.getSnapshot();

    expect(snap).toHaveProperty("slots");
    expect(snap).toHaveProperty("queue");
    expect(snap).toHaveProperty("history");
    expect(snap).toHaveProperty("staged");
    expect(snap).toHaveProperty("pasteCapability");
    expect(snap).toHaveProperty("secretCount");
    expect(snap).toHaveProperty("nextExpiryMs");
    expect(snap).toHaveProperty("lastPersistenceError");

    expect(snap.settings).toHaveProperty("strictSecretMask");
    expect(snap.settings).toHaveProperty("reducedMotion");
    expect(snap.settings).toHaveProperty("watchClipboard");
    expect(snap.settings).toHaveProperty("toggleChord");
    expect(snap.settings).toHaveProperty("popChord");
  });
});
