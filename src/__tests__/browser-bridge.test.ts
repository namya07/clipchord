import { describe, expect, it } from "vitest";
import { createBrowserBridge } from "../bridge/browser";
import { applyTransform, detectSecret, maskSecret } from "../bridge/transforms";

describe("browser transforms and secret detection", () => {
  it("supports all 10 developer transform modes", () => {
    const json = '{"user_id": 7, "meta": {"ok": true}}';
    expect(applyTransform(json, "RAW").output).toBe(json);
    expect(applyTransform(json, "TS").output).toContain("export interface Root");
    expect(applyTransform(json, "ENV").output).toContain("META_OK=true");
    expect(applyTransform('{\n  "a": 1\n}', "1-LINE").output).toBe('{"a":1}');
    expect(applyTransform("user_name = firstName", "CASE").output).toBe("userName = first_name");
    expect(applyTransform('{"a":1}', "FMT").output).toContain('  "a": 1');
    expect(applyTransform(json, "ZOD").output).toContain("z.object(");
    expect(applyTransform(json, "YAML").output).toContain("user_id: 7");

    const enc = applyTransform("clipchord!", "B64");
    expect(enc.applied).toBe(true);
    expect(applyTransform(enc.output, "B64").output).toBe("clipchord!");

    const urlEnc = applyTransform("a b?c=1", "URL");
    expect(urlEnc.output).toBe("a%20b%3Fc%3D1");
    expect(applyTransform(urlEnc.output, "URL").output).toBe("a b?c=1");
  });

  it("detects JSON, YAML, and CLI secrets while ignoring placeholders and UUIDs", () => {
    expect(detectSecret('{"credentials":{"client_secret":"s3cr3tValue987"}}')).toBe("JSON Secret");
    expect(detectSecret("service: api\n  db_password: superSecretValue!")).toBe("YAML Secret");
    expect(detectSecret("cli deploy --token=prodToken99887766")).toBe("CLI Secret");
    expect(detectSecret("curl -u admin:pass1234 https://api.example.com")).toBe("CLI Secret");

    expect(detectSecret("550e8400-e29b-41d4-a716-446655440000")).toBeNull();
    expect(detectSecret('{"user_id":1042,"db":{"host":"127.0.0.1"}}')).toBeNull();
    expect(detectSecret('{"password":"changeme","api_key":"your_api_key"}')).toBeNull();
  });

  it("masks secrets completely when strict mode is enabled", () => {
    const fakeStripe = ["sk", "live", "demo99x7aB2cD3eF4gH59f2a"].join("_");
    expect(maskSecret(fakeStripe, false)).toContain("9f2a");
    expect(maskSecret(fakeStripe, true)).toBe("••••••••••••••••");
  });
});

describe("browser bridge lifecycle", () => {
  it("applies strictSecretMask across slots, queue, and history", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const initial = await bridge.getSnapshot();
    const updated = await bridge.updateSettings({
      ...initial.settings,
      strictSecretMask: true,
    });
    expect(updated.slots[2]?.preview).toBe("••••••••••••••••");
    expect(updated.queue[1]?.preview).toBe("••••••••••••••••");
    expect(updated.history.some((h) => h.isSecret && h.preview === "••••••••••••••••")).toBe(true);
  });

  it("exports non-secret JSON and strips injected secrets on import", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const secret = ["sk", "live", "injectedSecretValue999999"].join("_");
    const exported = await bridge.exportDeckJson();
    expect(exported).not.toContain("demo99x7aB2cD3eF4gH59f2a");

    const parsed = JSON.parse(exported) as {
      schemaVersion: number;
      slots: Array<Record<string, unknown> | null>;
      history: Array<{ content: string }>;
    };
    parsed.slots[6] = { content: secret, label: "BAD", locked: false };
    parsed.slots[7] = { content: "echo safe-import", label: "SAFE", locked: false };
    const snap = await bridge.importDeckJson(JSON.stringify(parsed));

    expect(snap.slots[6]).toBeNull();
    expect(snap.slots[7]?.preview).toBe("echo safe-import");
  });

  it("handles zipper FIFO, burnAllSecrets, and history dedup/pin", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const first = await bridge.popZipper("RAW");
    expect(first.previewOutput).toBe("oauth_client_88412");

    const burned = await bridge.burnAllSecrets();
    expect(burned.secretCount).toBe(0);
    expect(burned.slots[2]).toBeNull();

    await bridge.storeSlot(8, "echo pinned");
    const afterStore = await bridge.storeSlot(8, "echo pinned");
    const matches = afterStore.history.filter((h) => h.preview === "echo pinned");
    expect(matches).toHaveLength(1);
  });

  it("copies transformed slot output directly without mutating deck or exposing secrets", async () => {
    const bridge = createBrowserBridge({ enableTimer: false });
    const tsOutcome = await bridge.copySlotTransformed(0, "TS");
    expect(tsOutcome.delivery).toBe("copiedOnly");
    expect(tsOutcome.transformUsed).toBe("TS");
    expect(tsOutcome.previewOutput).toContain("export interface Root");

    const secretOutcome = await bridge.copySlotTransformed(2, "RAW");
    expect(secretOutcome.delivery).toBe("copiedOnly");
    expect(secretOutcome.previewOutput).toContain("[SECRET COPIED");
  });
});
