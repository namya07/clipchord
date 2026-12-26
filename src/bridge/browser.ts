import type { ClipChordBridge, HudModeEvent } from "../bridge";
import type {
  AppSettings,
  ContentKind,
  DeckSnapshot,
  StagedClipboardView,
  ToastEventPayload,
} from "../types";
import {
  applyTransform,
  buildPreview,
  classifyContent,
  detectSecret,
  maskSecret,
  TRANSFORM_REGISTRY,
} from "./transforms";

interface MockEntry {
  id: number;
  content: string;
  label: string | null;
  kind: ContentKind;
  isSecret: boolean;
  secretType: string | null;
  manualOverride: boolean;
  locked: boolean;
  createdAtMs: number;
  expiresAtMs: number | null;
  ttlSeconds: number | null;
}

interface PersistedEntryJson {
  content: string;
  label?: string | null;
  locked?: boolean;
  manualOverride?: boolean;
  createdAtMs?: number;
}

interface PersistedDeckJson {
  schemaVersion: number;
  slots: Array<PersistedEntryJson | null>;
  queue?: PersistedEntryJson[];
  history?: PersistedEntryJson[];
}

const MAX_HISTORY_LEN = 40;
const MAX_LABEL_CHARS = 20;

function sanitizeLabel(label: string | null): string | null {
  if (!label) return null;
  const cleaned = label.trim().replace(/[\r\n]+/g, " ");
  return cleaned ? cleaned.slice(0, MAX_LABEL_CHARS) : null;
}

/** Browser-only preview simulator matching Rust IPC contracts for `npm run dev` and unit tests. */
export function createBrowserBridge(opts?: { enableTimer?: boolean }): ClipChordBridge {
  let nextId = 1;
  const alloc = () => nextId++;
  const slots: (MockEntry | null)[] = Array(9).fill(null);
  const queue: MockEntry[] = [];
  const history: MockEntry[] = [];
  let stagedRaw: string | null =
    "SELECT user_id, billing_tier FROM workspaces WHERE is_active = true;";
  let stagedCapture: { raw: string | null; captureId: number; capturedAtMs: number } | null = null;
  let lastPersistenceError: string | null = null;
  let settings: AppSettings = {
    toggleChord: "Ctrl+Alt+V",
    popChord: "Ctrl+Alt+Q",
    secretTtlSeconds: 300,
    pasteDelayMs: 90,
    autoPaste: true,
    theme: "dark",
    strictSecretMask: false,
    reducedMotion: false,
    watchClipboard: true,
  };

  const deckListeners = new Set<(s: DeckSnapshot) => void>();
  const toastListeners = new Set<(t: ToastEventPayload) => void>();
  const modeListeners = new Set<(m: HudModeEvent) => void>();

  const makeEntry = (
    raw: string,
    label: string | null = null,
    locked = false,
    manualOverride = false,
  ): MockEntry => {
    const detected = detectSecret(raw);
    const isSecret = manualOverride ? !detected : Boolean(detected);
    const now = Date.now();
    return {
      id: alloc(),
      content: raw,
      label: sanitizeLabel(label),
      kind: classifyContent(raw, isSecret),
      isSecret,
      secretType: isSecret ? (detected ?? "Manual Secret") : null,
      manualOverride,
      locked: isSecret ? false : locked,
      createdAtMs: now,
      expiresAtMs: isSecret ? now + settings.secretTtlSeconds * 1000 : null,
      ttlSeconds: isSecret ? settings.secretTtlSeconds : null,
    };
  };

  const recordHistory = (raw: string) => {
    if (!raw.trim()) return;
    const idx = history.findIndex((h) => h.content === raw);
    if (idx >= 0) {
      const [item] = history.splice(idx, 1);
      item.createdAtMs = Date.now();
      if (item.isSecret) {
        item.ttlSeconds = settings.secretTtlSeconds;
        item.expiresAtMs = Date.now() + settings.secretTtlSeconds * 1000;
      }
      history.unshift(item);
      return;
    }
    history.unshift(makeEntry(raw));
    if (history.length > MAX_HISTORY_LEN) history.length = MAX_HISTORY_LEN;
  };

  const buildStagedView = (): StagedClipboardView | null => {
    if (!stagedCapture) return null;
    if (!stagedCapture.raw?.trim()) {
      return {
        captureId: stagedCapture.captureId,
        preview: "",
        byteLen: 0,
        isSecret: false,
        secretType: null,
        kind: "TEXT",
        capturedAtMs: stagedCapture.capturedAtMs,
        emptyReason: "Clipboard is empty.",
      };
    }
    const detected = detectSecret(stagedCapture.raw);
    const isSecret = Boolean(detected);
    return {
      captureId: stagedCapture.captureId,
      preview: buildPreview(stagedCapture.raw, isSecret, settings.strictSecretMask),
      byteLen: stagedCapture.raw.length,
      isSecret,
      secretType: detected,
      kind: classifyContent(stagedCapture.raw, isSecret),
      capturedAtMs: stagedCapture.capturedAtMs,
      emptyReason: null,
    };
  };

  const stageCurrent = () => {
    stagedCapture = {
      captureId: alloc(),
      raw: stagedRaw?.trim() ? stagedRaw : null,
      capturedAtMs: Date.now(),
    };
    if (stagedCapture.raw) {
      recordHistory(stagedCapture.raw);
    }
  };

  // Seed realistic synthetic developer clips so preview comes alive immediately.
  const demoStripe = ["sk", "live", "demo99x7aB2cD3eF4gH59f2a"].join("_");
  slots[0] = makeEntry(
    JSON.stringify(
      {
        user_id: 1042,
        handle: "arjun_dev",
        plan: "pro",
        roles: ["admin", "builder"],
        billing: { active: true, seats: 5 },
      },
      null,
      2,
    ),
    "USER",
  );
  slots[1] = makeEntry(
    "SELECT user_id, created_at, plan_slug\nFROM active_workspaces\nWHERE trial_expired = false;",
    "QUERY",
    true,
  );
  slots[2] = makeEntry(demoStripe, "STRIPE");
  slots[3] = makeEntry("https://api.clipchord.dev/v2/webhooks/stripe", "HOOK");
  slots[4] = makeEntry(
    '{\n  "db": { "host": "127.0.0.1", "port": 5432 },\n  "app_name": "ClipChord Studio"\n}',
    "DB CFG",
  );
  slots[5] = makeEntry(
    'curl -X POST \\\n  https://api.clipchord.dev/v2/deploy \\\n  -H "Content-Type: application/json" \\\n  -d \'{"env":"prod"}\'',
    "DEPLOY",
  );

  queue.push(
    makeEntry("oauth_client_88412"),
    makeEntry(["ghp", "demoTokenForPreviewOnly9941"].join("_")),
    makeEntry("https://app.clipchord.dev/oauth/callback"),
  );

  recordHistory("dev@clipchord.dev");
  recordHistory("docker compose up -d --build");
  recordHistory("https://api.clipchord.dev/v2/webhooks/stripe");
  recordHistory(slots[0]!.content);
  recordHistory(demoStripe);
  stageCurrent();

  const toQueueView = (e: MockEntry) => ({
    id: e.id,
    preview: buildPreview(e.content, e.isSecret, settings.strictSecretMask),
    kind: e.kind,
    isSecret: e.isSecret,
    secretType: e.secretType,
    createdAtMs: e.createdAtMs,
    expiresAtMs: e.expiresAtMs,
    ttlSeconds: e.ttlSeconds,
  });

  const snapshot = (): DeckSnapshot => {
    const slotViews = slots.map((e, index) =>
      e
        ? {
            index,
            id: e.id,
            preview: buildPreview(e.content, e.isSecret, settings.strictSecretMask),
            label: e.label,
            kind: e.kind,
            locked: e.locked,
            isSecret: e.isSecret,
            secretType: e.secretType,
            manualOverride: e.manualOverride,
            createdAtMs: e.createdAtMs,
            expiresAtMs: e.expiresAtMs,
            ttlSeconds: e.ttlSeconds,
          }
        : null,
    );
    const expiries = [
      ...slots.filter((s): s is MockEntry => Boolean(s?.expiresAtMs)).map((s) => s.expiresAtMs!),
      ...queue.filter((q) => Boolean(q.expiresAtMs)).map((q) => q.expiresAtMs!),
      ...history.filter((h) => Boolean(h.expiresAtMs)).map((h) => h.expiresAtMs!),
    ];
    return {
      slots: slotViews,
      queue: queue.map(toQueueView),
      history: history.map(toQueueView),
      staged: buildStagedView(),
      settings: { ...settings },
      pasteCapability: {
        mode: "autoPaste",
        platform: "browser-preview",
        reason: null,
      },
      shortcuts: [
        { id: "toggle", chord: settings.toggleChord, registered: true, error: null },
        { id: "pop", chord: settings.popChord, registered: true, error: null },
      ],
      secretCount:
        slots.filter((s) => s?.isSecret).length +
        queue.filter((q) => q.isSecret).length +
        history.filter((h) => h.isSecret).length,
      nextExpiryMs: expiries.length ? Math.min(...expiries) : null,
      lastPersistenceError,
    };
  };

  const emitDeck = () => {
    const snap = snapshot();
    deckListeners.forEach((cb) => {
      cb(snap);
    });
    return snap;
  };

  const emitToast = (payload: ToastEventPayload) => {
    toastListeners.forEach((cb) => {
      cb(payload);
    });
  };

  if (opts?.enableTimer !== false && typeof window !== "undefined") {
    window.setInterval(() => {
      const now = Date.now();
      let burned = 0;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i]?.expiresAtMs && slots[i]!.expiresAtMs! <= now) {
          slots[i] = null;
          burned++;
        }
      }
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].expiresAtMs && queue[i].expiresAtMs! <= now) {
          queue.splice(i, 1);
          burned++;
        }
      }
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].expiresAtMs && history[i].expiresAtMs! <= now) {
          history.splice(i, 1);
          burned++;
        }
      }
      if (burned > 0) {
        emitDeck();
        emitToast({
          kind: "burn",
          title: `Burned ${burned} secret${burned > 1 ? "s" : ""}`,
          detail: "Cleared from preview RAM",
        });
      }
    }, 500);
  }

  const toPersistedDeck = (): PersistedDeckJson => ({
    schemaVersion: 2,
    slots: slots.map((e) =>
      e && !e.isSecret
        ? {
            content: e.content,
            label: e.label,
            locked: e.locked,
            manualOverride: e.manualOverride,
            createdAtMs: e.createdAtMs,
          }
        : null,
    ),
    queue: queue
      .filter((e) => !e.isSecret)
      .map((e) => ({
        content: e.content,
        label: null,
        locked: false,
        manualOverride: e.manualOverride,
        createdAtMs: e.createdAtMs,
      })),
    history: history
      .filter((e) => !e.isSecret)
      .map((e) => ({
        content: e.content,
        label: null,
        locked: false,
        manualOverride: e.manualOverride,
        createdAtMs: e.createdAtMs,
      })),
  });

  return {
    getSnapshot: async () => snapshot(),
    getTransforms: async () => TRANSFORM_REGISTRY,
    refreshStagedClipboard: async () => {
      try {
        if (navigator.clipboard?.readText) {
          const text = await navigator.clipboard.readText();
          if (text) stagedRaw = text;
        }
      } catch {
        /* fallback to current demo clipboard */
      }
      stageCurrent();
      return emitDeck();
    },
    commitStagedToSlot: async (captureId, slotIndex) => {
      if (slotIndex < 0 || slotIndex > 8) throw new Error("Slot out of range.");
      if (slots[slotIndex]?.locked) {
        throw new Error(`Slot ${slotIndex + 1} is locked. Unlock before overwriting.`);
      }
      if (!stagedCapture || stagedCapture.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      slots[slotIndex] = makeEntry(stagedCapture.raw);
      recordHistory(stagedCapture.raw);
      return emitDeck();
    },
    commitStagedToQueue: async (captureId) => {
      if (queue.length >= 50) throw new Error("Zipper queue is full (max 50 items).");
      if (!stagedCapture || stagedCapture.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      queue.push(makeEntry(stagedCapture.raw));
      recordHistory(stagedCapture.raw);
      return emitDeck();
    },
    storeSlot: async (slotIndex, content) => {
      if (slotIndex < 0 || slotIndex > 8) throw new Error("Slot out of range.");
      if (slots[slotIndex]?.locked) {
        throw new Error(`Slot ${slotIndex + 1} is locked. Unlock before overwriting.`);
      }
      slots[slotIndex] = makeEntry(content);
      recordHistory(content);
      return emitDeck();
    },
    setSlotLabel: async (slotIndex, label) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      entry.label = sanitizeLabel(label);
      return emitDeck();
    },
    pasteSlot: async (slotIndex, transform) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      const res = applyTransform(entry.content, transform);
      const out = res.applied ? res.output : entry.content;
      try {
        await navigator.clipboard?.writeText(out);
      } catch {
        /* optional in preview */
      }
      return {
        delivery: settings.autoPaste ? "autoPasted" : "copiedOnly",
        fallbackReason: settings.autoPaste ? null : "Auto-Paste disabled in settings.",
        transformUsed: res.applied ? transform : "RAW",
        transformFallback: res.applied ? null : res.fallbackReason,
        snapshot: snapshot(),
        previewOutput: entry.isSecret
          ? `[SECRET PASTED — ${maskSecret(entry.content, settings.strictSecretMask)}]`
          : out,
      };
    },
    copySlotTransformed: async (slotIndex, transform) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      const res = applyTransform(entry.content, transform);
      const out = res.applied ? res.output : entry.content;
      try {
        await navigator.clipboard?.writeText(out);
      } catch {
        /* optional in preview */
      }
      return {
        delivery: "copiedOnly",
        fallbackReason: null,
        transformUsed: res.applied ? transform : "RAW",
        transformFallback: res.applied ? null : res.fallbackReason,
        snapshot: snapshot(),
        previewOutput: entry.isSecret
          ? `[SECRET COPIED — ${maskSecret(entry.content, settings.strictSecretMask)}]`
          : out,
      };
    },
    popZipper: async (transform) => {
      const entry = queue.shift();
      if (!entry) throw new Error("Zipper queue is empty.");
      const res = applyTransform(entry.content, transform);
      const out = res.applied ? res.output : entry.content;
      const snap = emitDeck();
      return {
        delivery: settings.autoPaste ? "autoPasted" : "copiedOnly",
        fallbackReason: settings.autoPaste ? null : "Auto-Paste disabled in settings.",
        transformUsed: res.applied ? transform : "RAW",
        transformFallback: res.applied ? null : res.fallbackReason,
        snapshot: snap,
        previewOutput: entry.isSecret
          ? `[SECRET POPPED — ${maskSecret(entry.content, settings.strictSecretMask)}]`
          : out,
      };
    },
    previewSlotTransform: async (slotIndex, transform) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      if (entry.isSecret) {
        const applied =
          transform === "RAW" ? true : applyTransform(entry.content, transform).applied;
        return {
          mode: transform,
          output: applied
            ? `[SECRET REDACTED — ${transform} transform ready for paste]`
            : "[SECRET REDACTED — transform unavailable for this payload]",
          applied,
          redacted: true,
          fallbackReason: applied ? null : `${transform} transform does not apply to this secret.`,
          warning: "Secret stays masked inside Rust memory.",
        };
      }
      return applyTransform(entry.content, transform);
    },
    toggleLockSlot: async (slotIndex) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      if (entry.isSecret) {
        throw new Error("Secret slots cannot be locked (auto-burn takes precedence).");
      }
      entry.locked = !entry.locked;
      return emitDeck();
    },
    toggleSecretOverride: async (slotIndex) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      const detected = detectSecret(entry.content);
      const nextSecret = !entry.isSecret;
      entry.isSecret = nextSecret;
      entry.manualOverride = nextSecret !== Boolean(detected);
      if (nextSecret) {
        entry.secretType = detected ?? "Manual Secret";
        entry.kind = "SECRET";
        entry.locked = false;
        entry.ttlSeconds = settings.secretTtlSeconds;
        entry.expiresAtMs = Date.now() + settings.secretTtlSeconds * 1000;
      } else {
        entry.secretType = null;
        entry.kind = classifyContent(entry.content, false);
        entry.ttlSeconds = null;
        entry.expiresAtMs = null;
      }
      return emitDeck();
    },
    clearSlot: async (slotIndex) => {
      slots[slotIndex] = null;
      return emitDeck();
    },
    clearZipper: async () => {
      queue.length = 0;
      return emitDeck();
    },
    burnAllSecrets: async () => {
      let count = 0;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i]?.isSecret) {
          slots[i] = null;
          count++;
        }
      }
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].isSecret) {
          queue.splice(i, 1);
          count++;
        }
      }
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].isSecret) {
          history.splice(i, 1);
          count++;
        }
      }
      if (stagedCapture?.raw && detectSecret(stagedCapture.raw)) {
        stagedCapture = null;
        stagedRaw = null;
        count++;
      }
      const snap = emitDeck();
      emitToast({
        kind: "burn",
        title: count > 0 ? `Burned ${count} secret(s)` : "No active secrets",
        detail: "Cleared from slots, queue & history",
      });
      return snap;
    },
    pasteHistoryItem: async (id, transform) => {
      const entry = history.find((h) => h.id === id);
      if (!entry) throw new Error("History item not found.");
      const res = applyTransform(entry.content, transform);
      const out = res.applied ? res.output : entry.content;
      return {
        delivery: settings.autoPaste ? "autoPasted" : "copiedOnly",
        fallbackReason: settings.autoPaste ? null : "Auto-Paste disabled in settings.",
        transformUsed: res.applied ? transform : "RAW",
        transformFallback: res.applied ? null : res.fallbackReason,
        snapshot: snapshot(),
        previewOutput: entry.isSecret
          ? `[SECRET PASTED — ${maskSecret(entry.content, settings.strictSecretMask)}]`
          : out,
      };
    },
    pinHistoryToSlot: async (id, slotIndex) => {
      if (slotIndex < 0 || slotIndex > 8) throw new Error("Slot out of range.");
      if (slots[slotIndex]?.locked) throw new Error(`Slot ${slotIndex + 1} is locked.`);
      const item = history.find((h) => h.id === id);
      if (!item) throw new Error("History item not found.");
      slots[slotIndex] = makeEntry(item.content);
      return emitDeck();
    },
    deleteHistoryItem: async (id) => {
      const idx = history.findIndex((h) => h.id === id);
      if (idx >= 0) history.splice(idx, 1);
      return emitDeck();
    },
    clearHistory: async () => {
      history.length = 0;
      return emitDeck();
    },
    retryPersistDeck: async () => {
      lastPersistenceError = null;
      const snap = emitDeck();
      emitToast({
        kind: "stash",
        title: "Deck saved",
        detail: "Browser preview state synced",
      });
      return snap;
    },
    refreshPasteCapability: async () => emitDeck(),
    exportDeckJson: async () => JSON.stringify(toPersistedDeck(), null, 2),
    importDeckJson: async (rawJson) => {
      const parsed = JSON.parse(rawJson) as PersistedDeckJson;
      if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) {
        throw new Error(`Unsupported deck schema version ${parsed.schemaVersion}`);
      }
      let imported = 0;
      for (let i = 0; i < Math.min(9, parsed.slots?.length ?? 0); i++) {
        const item = parsed.slots[i];
        if (!item || slots[i]?.locked || !item.content?.trim()) continue;
        const entry = makeEntry(item.content, item.label ?? null, Boolean(item.locked));
        if (!entry.isSecret) {
          slots[i] = entry;
          imported++;
        }
      }
      for (const item of [...(parsed.history ?? [])].slice(0, MAX_HISTORY_LEN).reverse()) {
        if (!item?.content?.trim() || detectSecret(item.content)) continue;
        if (!history.some((h) => h.content === item.content)) {
          recordHistory(item.content);
          imported++;
        }
      }
      const snap = emitDeck();
      emitToast({
        kind: "stash",
        title: `Imported ${imported} item(s)`,
        detail: "Secrets & locked slots were skipped",
      });
      return snap;
    },
    updateSettings: async (next) => {
      settings = {
        ...next,
        toggleChord: next.toggleChord.trim() || "Ctrl+Alt+V",
        popChord: next.popChord.trim() || "Ctrl+Alt+Q",
        secretTtlSeconds: Math.min(3600, Math.max(30, Math.round(next.secretTtlSeconds))),
        pasteDelayMs: Math.min(500, Math.max(20, Math.round(next.pasteDelayMs))),
        strictSecretMask: Boolean(next.strictSecretMask),
        reducedMotion: Boolean(next.reducedMotion),
        watchClipboard: Boolean(next.watchClipboard),
      };
      return emitDeck();
    },
    setWindowMode: async () => {},
    collapseIsland: async () => {
      modeListeners.forEach((cb) => {
        cb("compact");
      });
    },
    hideHud: async () => {
      modeListeners.forEach((cb) => {
        cb("compact");
      });
    },
    stageDemoClipboard: async (text: string) => {
      stagedRaw = text;
      stageCurrent();
      return emitDeck();
    },
    enqueueDemoItems: async (items: string[]) => {
      for (const item of items) {
        if (queue.length < 50) queue.push(makeEntry(item));
        recordHistory(item);
      }
      return emitDeck();
    },
    onHudMode: async (cb) => {
      modeListeners.add(cb);
      return () => {
        modeListeners.delete(cb);
      };
    },
    onDeckUpdated: async (cb) => {
      deckListeners.add(cb);
      return () => {
        deckListeners.delete(cb);
      };
    },
    onToast: async (cb) => {
      toastListeners.add(cb);
      return () => {
        toastListeners.delete(cb);
      };
    },
  };
}
