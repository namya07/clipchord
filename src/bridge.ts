import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppSettings,
  ContentKind,
  DeckSnapshot,
  PasteOutcome,
  StagedClipboardView,
  ToastEventPayload,
  TransformMode,
  TransformResult,
} from "./types";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type HudModeEvent = "compact" | "expanded" | "settings";

export interface ClipChordBridge {
  getSnapshot(): Promise<DeckSnapshot>;
  refreshStagedClipboard(): Promise<DeckSnapshot>;
  commitStagedToSlot(captureId: number, slotIndex: number): Promise<DeckSnapshot>;
  commitStagedToQueue(captureId: number): Promise<DeckSnapshot>;
  storeSlot(slotIndex: number, content: string): Promise<DeckSnapshot>;
  pasteSlot(slotIndex: number, transform: TransformMode): Promise<PasteOutcome>;
  popZipper(transform: TransformMode): Promise<PasteOutcome>;
  previewSlotTransform(slotIndex: number, transform: TransformMode): Promise<TransformResult>;
  toggleLockSlot(slotIndex: number): Promise<DeckSnapshot>;
  toggleSecretOverride(slotIndex: number): Promise<DeckSnapshot>;
  clearSlot(slotIndex: number): Promise<DeckSnapshot>;
  clearZipper(): Promise<DeckSnapshot>;
  updateSettings(settings: AppSettings): Promise<DeckSnapshot>;
  collapseIsland(): Promise<void>;
  hideHud(): Promise<void>;
  /** Preview-only helper to load sample text into the browser mock clipboard. */
  stageDemoClipboard?(text: string): Promise<DeckSnapshot>;
  enqueueDemoItems?(items: string[]): Promise<DeckSnapshot>;
  onHudMode(cb: (mode: HudModeEvent) => void): Promise<UnlistenFn>;
  onDeckUpdated(cb: (snapshot: DeckSnapshot) => void): Promise<UnlistenFn>;
  onToast(cb: (payload: ToastEventPayload) => void): Promise<UnlistenFn>;
}

// ---------------------------------------------------------------------------
// Production Tauri v2 IPC Bridge
// ---------------------------------------------------------------------------

function createTauriBridge(): ClipChordBridge {
  return {
    getSnapshot: () => invoke<DeckSnapshot>("get_deck_snapshot"),
    refreshStagedClipboard: () => invoke<DeckSnapshot>("refresh_staged_clipboard"),
    commitStagedToSlot: (captureId, slotIndex) =>
      invoke<DeckSnapshot>("commit_staged_to_slot", { captureId, slotIndex }),
    commitStagedToQueue: (captureId) =>
      invoke<DeckSnapshot>("commit_staged_to_queue", { captureId }),
    storeSlot: (slotIndex, content) =>
      invoke<DeckSnapshot>("store_slot", { slotIndex, content }),
    pasteSlot: (slotIndex, transform) =>
      invoke<PasteOutcome>("paste_slot", { slotIndex, transform }),
    popZipper: (transform) => invoke<PasteOutcome>("pop_zipper", { transform }),
    previewSlotTransform: (slotIndex, transform) =>
      invoke<TransformResult>("preview_slot_transform", { slotIndex, transform }),
    toggleLockSlot: (slotIndex) =>
      invoke<DeckSnapshot>("toggle_lock_slot", { slotIndex }),
    toggleSecretOverride: (slotIndex) =>
      invoke<DeckSnapshot>("toggle_secret_override", { slotIndex }),
    clearSlot: (slotIndex) => invoke<DeckSnapshot>("clear_slot", { slotIndex }),
    clearZipper: () => invoke<DeckSnapshot>("clear_zipper"),
    updateSettings: (settings) =>
      invoke<DeckSnapshot>("update_settings", { settings }),
    collapseIsland: () => invoke<void>("collapse_island"),
    hideHud: () => invoke<void>("hide_hud"),
    onHudMode: (cb) =>
      listen<HudModeEvent>("clipchord://hud-mode", (e) => cb(e.payload)),
    onDeckUpdated: (cb) =>
      listen<DeckSnapshot>("clipchord://deck-updated", (e) => cb(e.payload)),
    onToast: (cb) =>
      listen<ToastEventPayload>("clipchord://toast", (e) => cb(e.payload)),
  };
}

// ---------------------------------------------------------------------------
// Browser UI Preview Bridge (matches Rust wire contracts for `npm run dev`)
// ---------------------------------------------------------------------------

interface MockEntry {
  id: number;
  content: string;
  kind: ContentKind;
  isSecret: boolean;
  secretType: string | null;
  manualOverride: boolean;
  locked: boolean;
  createdAtMs: number;
  expiresAtMs: number | null;
  ttlSeconds: number | null;
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "PEM Key", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { label: "Stripe Key", regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/ },
  { label: "Stripe Webhook", regex: /\bwhsec_[A-Za-z0-9]{16,}\b/ },
  { label: "Anthropic Key", regex: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/ },
  { label: "OpenAI Key", regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/ },
  { label: "GitHub Token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { label: "AWS Key", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { label: "npm Token", regex: /\bnpm_[A-Za-z0-9]{20,}\b/ },
  { label: "JWT", regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { label: "Auth Header", regex: /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/i },
  { label: "DB URL", regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^:\s/@]+:[^@\s]+@[^\s]+/i },
  { label: "Env Secret", regex: /^\s*(?:export\s+)?[A-Z0-9_]*(?:API_KEY|SECRET_KEY|PRIVATE_KEY|DB_PASSWORD|CLIENT_SECRET|ACCESS_TOKEN|AUTH_TOKEN|SIGNING_SECRET|WEBHOOK_SECRET)\s*=\s*['"]?[^\s'"]{6,}/im },
];

function detectSecret(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const rule of SECRET_PATTERNS) {
    if (rule.regex.test(trimmed)) return rule.label;
  }
  return null;
}

function maskSecret(raw: string): string {
  const line = (raw.split(/\r?\n/)[0] ?? "").trim();
  if (line.length < 12) return "••••••••";
  const sep = line.search(/[_-]/);
  let prefixLen = 4;
  if (sep >= 0) {
    prefixLen = Math.min(Math.max(sep + 1, 3), 8, Math.max(3, line.length - 6));
  } else if (/^bearer /i.test(line)) {
    prefixLen = 7;
  } else if (/^basic /i.test(line)) {
    prefixLen = 6;
  } else if (line.includes("://")) {
    prefixLen = Math.min(line.indexOf("://") + 3, 12);
  }
  return `${line.slice(0, prefixLen)}••••${line.slice(-4)}`;
}

function buildPreview(raw: string, isSecret: boolean): string {
  if (isSecret) return maskSecret(raw);
  const norm = raw.replace(/\r\n/g, "\n").trim();
  return norm.length <= 240 ? norm : `${norm.slice(0, 240)}…`;
}

function classifyContent(raw: string, isSecret: boolean): ContentKind {
  if (isSecret) return "SECRET";
  const t = raw.trim();
  if (!t) return "TEXT";
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      JSON.parse(t);
      return "JSON";
    } catch {
      /* continue */
    }
  }
  if (!t.includes("\n") && !t.includes(" ") && /^(https?|wss?):\/\//.test(t)) {
    return "URL";
  }
  const upper = t.toUpperCase();
  if (
    upper.startsWith("SELECT ") ||
    upper.startsWith("INSERT ") ||
    upper.startsWith("UPDATE ") ||
    upper.startsWith("DELETE ") ||
    /\b(const|let|function|export|import|fn|pub fn|def|class|interface|curl|docker|git)\b/.test(t) ||
    t.includes("=>") ||
    t.includes("===")
  ) {
    return "CODE";
  }
  return "TEXT";
}

function toPascal(raw: string): string {
  const parts = raw.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "NestedItem";
  const out = parts.map((p) => p[0].toUpperCase() + p.slice(1)).join("");
  return /^\d/.test(out) ? `T${out}` : out;
}

function tsKey(k: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
}

function jsonToTs(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return { mode: "TS", output: "", applied: false, redacted: false, fallbackReason: "Input is empty; expected a JSON object or array.", warning: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return { mode: "TS", output: "", applied: false, redacted: false, fallbackReason: "Input is not valid JSON.", warning: null };
  }

  const interfaces: string[] = [];
  const used = new Set<string>();
  const alloc = (hint: string): string => {
    const base = toPascal(hint);
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let i = 2;
    while (used.has(`${base}${i}`)) i++;
    const name = `${base}${i}`;
    used.add(name);
    return name;
  };

  const buildObj = (hint: string, objs: Record<string, unknown>[], depth: number): string => {
    const name = alloc(hint);
    if (depth > 8) {
      interfaces.push(`export interface ${name} {\n  [key: string]: unknown;\n}`);
      return name;
    }
    const keys = new Map<string, unknown[]>();
    for (const obj of objs) {
      for (const [k, v] of Object.entries(obj)) {
        const list = keys.get(k) ?? [];
        list.push(v);
        keys.set(k, list);
      }
    }
    const lines: string[] = [];
    for (const [k, vals] of Array.from(keys.entries()).sort(([a], [b]) => a.localeCompare(b))) {
      const opt = vals.length < objs.length ? "?" : "";
      lines.push(`  ${tsKey(k)}${opt}: ${inferUnion(vals, k, depth + 1)};`);
    }
    interfaces.push(lines.length ? `export interface ${name} {\n${lines.join("\n")}\n}` : `export interface ${name} {}`);
    return name;
  };

  const inferUnion = (vals: unknown[], hint: string, depth: number): string => {
    if (vals.length === 0 || depth > 8) return "unknown";
    const types: string[] = [];
    const add = (x: string) => {
      if (!types.includes(x)) types.push(x);
    };
    const objs: Record<string, unknown>[] = [];
    const arrElems: unknown[] = [];
    for (const v of vals) {
      if (v === null) add("null");
      else if (Array.isArray(v)) {
        if (v.length === 0) add("unknown[]");
        arrElems.push(...v);
      } else if (typeof v === "object") objs.push(v as Record<string, unknown>);
      else add(typeof v);
    }
    if (objs.length) add(buildObj(hint, objs, depth));
    if (arrElems.length) {
      const idx = types.indexOf("unknown[]");
      if (idx >= 0) types.splice(idx, 1);
      const elem = inferUnion(arrElems, `${hint}Item`, depth + 1);
      add(elem.includes(" | ") ? `(${elem})[]` : `${elem}[]`);
    }
    return types.join(" | ") || "unknown";
  };

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { mode: "TS", output: "export type Root = unknown[];", applied: true, redacted: false, fallbackReason: null, warning: null };
    }
    const elem = inferUnion(parsed, "RootItem", 1);
    const root = elem.includes(" | ") ? `export type Root = (${elem})[];` : `export type Root = ${elem}[];`;
    return {
      mode: "TS",
      output: [root, ...interfaces.reverse()].join("\n\n"),
      applied: true,
      redacted: false,
      fallbackReason: null,
      warning: null,
    };
  }
  if (parsed && typeof parsed === "object") {
    buildObj("Root", [parsed as Record<string, unknown>], 0);
    return {
      mode: "TS",
      output: interfaces.reverse().join("\n\n"),
      applied: true,
      redacted: false,
      fallbackReason: null,
      warning: null,
    };
  }
  return { mode: "TS", output: "", applied: false, redacted: false, fallbackReason: "Root JSON must be an object or array.", warning: null };
}

function sanitizeEnvKey(k: string): string {
  const cleaned = k.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  if (!cleaned) return "KEY";
  return /^\d/.test(cleaned) ? `ENV_${cleaned}` : cleaned;
}

function formatEnvVal(v: string): string {
  if (v && !/[\s#$"'\\;=]/.test(v)) return v;
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\$/g, "\\$")}"`;
}

function toEnv(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "ENV", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  const pairs: Array<[string, string]> = [];
  let parsedJson = false;
  try {
    const val = JSON.parse(t);
    parsedJson = true;
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      return { mode: "ENV", output: "", applied: false, redacted: false, fallbackReason: "ENV requires a JSON object or key/value lines.", warning: null };
    }
    const walk = (prefix: string, node: unknown) => {
      if (node && typeof node === "object" && !Array.isArray(node)) {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          walk(prefix ? `${prefix}_${sanitizeEnvKey(k)}` : sanitizeEnvKey(k), v);
        }
      } else if (Array.isArray(node)) {
        pairs.push([prefix, JSON.stringify(node)]);
      } else if (node === null || node === undefined) {
        pairs.push([prefix, ""]);
      } else {
        pairs.push([prefix, String(node)]);
      }
    };
    walk("", val);
  } catch {
    if (!parsedJson) {
      for (const rawLine of t.split(/\r?\n/)) {
        const line = rawLine.trim().replace(/^export\s+/, "");
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq > 0 && !line.slice(0, eq).includes(" ") && !line.slice(0, eq).includes("://")) {
          const val = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
          pairs.push([sanitizeEnvKey(line.slice(0, eq)), val]);
          continue;
        }
        const colon = line.indexOf(":");
        if (colon > 0 && !line.slice(colon).startsWith("://")) {
          const key = line.slice(0, colon).trim();
          if (/^[A-Za-z0-9_.-]+$/.test(key)) {
            const val = line.slice(colon + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
            pairs.push([sanitizeEnvKey(key), val]);
          }
        }
      }
    }
  }
  if (!pairs.length) {
    return { mode: "ENV", output: "", applied: false, redacted: false, fallbackReason: "No JSON keys or key=value / key: value pairs detected.", warning: null };
  }
  return {
    mode: "ENV",
    output: pairs.map(([k, v]) => `${k}=${formatEnvVal(v)}`).join("\n"),
    applied: true,
    redacted: false,
    fallbackReason: null,
    warning: null,
  };
}

function toOneLine(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "1-LINE", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      return { mode: "1-LINE", output: JSON.stringify(JSON.parse(t)), applied: true, redacted: false, fallbackReason: null, warning: null };
    } catch {
      /* fall through */
    }
  }
  const hasComment = t.split(/\r?\n/).some((l) => l.trimStart().startsWith("//"));
  const joined = t
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/\\$/, "").trimEnd())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
  return {
    mode: "1-LINE",
    output: joined,
    applied: true,
    redacted: false,
    fallbackReason: null,
    warning: hasComment ? "Contains `//` comments; collapsing may comment out following code." : null,
  };
}

function convertCase(input: string): TransformResult {
  if (!input.trim()) return { mode: "CASE", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  let changed = false;
  const snakeToCamel = (tok: string) =>
    tok
      .toLowerCase()
      .replace(/^(_+)/, (m) => m)
      .replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())
      .replace(/_/g, "");
  const camelToSnake = (tok: string) =>
    tok
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/([a-z])(\d)/g, "$1_$2")
      .toLowerCase();

  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < input.length) {
    const ch = input[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < input.length) {
        out += input[++i];
      } else if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (input.startsWith("http://", i) || input.startsWith("https://", i)) {
      while (i < input.length && !/[\s,;)\]]/.test(input[i])) out += input[i++];
      continue;
    }
    if (/[A-Za-z0-9_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i])) i++;
      const tok = input.slice(start, i);
      if (tok.includes("_") && /[A-Za-z]/.test(tok)) {
        const next = snakeToCamel(tok);
        if (next !== tok) changed = true;
        out += next;
      } else if (/[A-Z]/.test(tok) && /[a-z]/.test(tok)) {
        const next = camelToSnake(tok);
        if (next !== tok) changed = true;
        out += next;
      } else {
        out += tok;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return {
    mode: "CASE",
    output: out,
    applied: changed,
    redacted: false,
    fallbackReason: changed ? null : "No snake_case or camelCase identifier tokens found.",
    warning: null,
  };
}

function applyTransform(input: string, mode: TransformMode): TransformResult {
  switch (mode) {
    case "RAW":
      return { mode, output: input, applied: true, redacted: false, fallbackReason: null, warning: null };
    case "TS":
      return jsonToTs(input);
    case "ENV":
      return toEnv(input);
    case "1-LINE":
      return toOneLine(input);
    case "CASE":
      return convertCase(input);
  }
}

function createPreviewBridge(): ClipChordBridge {
  let nextId = 1;
  const alloc = () => nextId++;
  const slots: (MockEntry | null)[] = Array(9).fill(null);
  const queue: MockEntry[] = [];
  let stagedRaw: string | null = "SELECT user_id, billing_tier FROM workspaces WHERE is_active = true;";
  let stagedCapture: { view: StagedClipboardView; raw: string | null } | null = null;
  let settings: AppSettings = {
    toggleChord: "Ctrl+Alt+V",
    popChord: "Ctrl+Alt+Q",
    secretTtlSeconds: 300,
    pasteDelayMs: 90,
    autoPaste: true,
    theme: "dark",
  };

  const deckListeners = new Set<(s: DeckSnapshot) => void>();
  const toastListeners = new Set<(t: ToastEventPayload) => void>();
  const modeListeners = new Set<(m: HudModeEvent) => void>();

  const makeEntry = (raw: string, locked = false, manualOverride = false): MockEntry => {
    const detected = detectSecret(raw);
    const isSecret = manualOverride ? !detected : Boolean(detected);
    const now = Date.now();
    return {
      id: alloc(),
      content: raw,
      kind: classifyContent(raw, isSecret),
      isSecret,
      secretType: isSecret ? detected ?? "Manual Secret" : null,
      manualOverride,
      locked: isSecret ? false : locked,
      createdAtMs: now,
      expiresAtMs: isSecret ? now + settings.secretTtlSeconds * 1000 : null,
      ttlSeconds: isSecret ? settings.secretTtlSeconds : null,
    };
  };

  const stageCurrent = (): StagedClipboardView => {
    const captureId = alloc();
    const now = Date.now();
    if (!stagedRaw || !stagedRaw.trim()) {
      const view: StagedClipboardView = {
        captureId,
        preview: "",
        byteLen: 0,
        isSecret: false,
        secretType: null,
        kind: "TEXT",
        capturedAtMs: now,
        emptyReason: "Clipboard is empty.",
      };
      stagedCapture = { view, raw: null };
      return view;
    }
    const detected = detectSecret(stagedRaw);
    const isSecret = Boolean(detected);
    const view: StagedClipboardView = {
      captureId,
      preview: buildPreview(stagedRaw, isSecret),
      byteLen: stagedRaw.length,
      isSecret,
      secretType: detected,
      kind: classifyContent(stagedRaw, isSecret),
      capturedAtMs: now,
      emptyReason: null,
    };
    stagedCapture = { view, raw: stagedRaw };
    return view;
  };

  // Seed realistic synthetic developer clips so the preview comes alive on first load.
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
  );
  slots[1] = makeEntry(
    "SELECT user_id, created_at, plan_slug\nFROM active_workspaces\nWHERE trial_expired = false;",
    true,
  );
  slots[2] = makeEntry(demoStripe);
  slots[3] = makeEntry("https://api.clipchord.dev/v2/webhooks/stripe");
  slots[4] = makeEntry(
    "{\n  \"db\": { \"host\": \"127.0.0.1\", \"port\": 5432 },\n  \"app_name\": \"ClipChord Studio\"\n}",
  );
  slots[5] = makeEntry(
    "curl -X POST \\\n  https://api.clipchord.dev/v2/deploy \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"env\":\"prod\"}'",
  );

  queue.push(
    makeEntry("oauth_client_88412"),
    makeEntry(["ghp", "demoTokenForPreviewOnly9941"].join("_")),
    makeEntry("https://app.clipchord.dev/oauth/callback"),
  );
  stageCurrent();

  const snapshot = (): DeckSnapshot => {
    const slotViews = slots.map((e, index) =>
      e
        ? {
            index,
            id: e.id,
            preview: buildPreview(e.content, e.isSecret),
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
    const queueViews = queue.map((e) => ({
      id: e.id,
      preview: buildPreview(e.content, e.isSecret),
      kind: e.kind,
      isSecret: e.isSecret,
      secretType: e.secretType,
      createdAtMs: e.createdAtMs,
      expiresAtMs: e.expiresAtMs,
      ttlSeconds: e.ttlSeconds,
    }));
    const expiries = [
      ...slots.filter((s): s is MockEntry => Boolean(s?.expiresAtMs)).map((s) => s.expiresAtMs!),
      ...queue.filter((q) => Boolean(q.expiresAtMs)).map((q) => q.expiresAtMs!),
    ];
    return {
      slots: slotViews,
      queue: queueViews,
      staged: stagedCapture?.view ?? null,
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
        slots.filter((s) => s?.isSecret).length + queue.filter((q) => q.isSecret).length,
      nextExpiryMs: expiries.length ? Math.min(...expiries) : null,
    };
  };

  const emitDeck = () => {
    const snap = snapshot();
    deckListeners.forEach((cb) => cb(snap));
    return snap;
  };

  const emitToast = (payload: ToastEventPayload) => {
    toastListeners.forEach((cb) => cb(payload));
  };

  // Live expiry check in browser preview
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
    if (burned > 0) {
      emitDeck();
      emitToast({
        kind: "burn",
        title: `Burned ${burned} secret${burned > 1 ? "s" : ""}`,
        detail: "Zeroized from RAM preview",
      });
    }
  }, 500);

  return {
    getSnapshot: async () => snapshot(),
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
      if (!stagedCapture || stagedCapture.view.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      slots[slotIndex] = makeEntry(stagedCapture.raw);
      return emitDeck();
    },
    commitStagedToQueue: async (captureId) => {
      if (queue.length >= 50) throw new Error("Zipper queue is full (max 50 items).");
      if (!stagedCapture || stagedCapture.view.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      queue.push(makeEntry(stagedCapture.raw));
      return emitDeck();
    },
    storeSlot: async (slotIndex, content) => {
      if (slotIndex < 0 || slotIndex > 8) throw new Error("Slot out of range.");
      if (slots[slotIndex]?.locked) {
        throw new Error(`Slot ${slotIndex + 1} is locked. Unlock before overwriting.`);
      }
      slots[slotIndex] = makeEntry(content);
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
        /* clipboard optional in headless preview */
      }
      return {
        delivery: settings.autoPaste ? "autoPasted" : "copiedOnly",
        fallbackReason: settings.autoPaste ? null : "Auto-Paste disabled in settings.",
        transformUsed: res.applied ? transform : "RAW",
        transformFallback: res.applied ? null : res.fallbackReason,
        snapshot: snapshot(),
        previewOutput: entry.isSecret ? `[SECRET PASTED — ${maskSecret(entry.content)}]` : out,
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
        previewOutput: entry.isSecret ? `[SECRET POPPED — ${maskSecret(entry.content)}]` : out,
      };
    },
    previewSlotTransform: async (slotIndex, transform) => {
      const entry = slots[slotIndex];
      if (!entry) throw new Error(`Slot ${slotIndex + 1} is empty.`);
      if (entry.isSecret) {
        const applied = transform === "RAW" ? true : applyTransform(entry.content, transform).applied;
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
      if (entry.isSecret) throw new Error("Secret slots cannot be locked (auto-burn takes precedence).");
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
    updateSettings: async (next) => {
      settings = {
        ...next,
        toggleChord: next.toggleChord.trim() || "Ctrl+Alt+V",
        popChord: next.popChord.trim() || "Ctrl+Alt+Q",
        secretTtlSeconds: Math.min(3600, Math.max(30, Math.round(next.secretTtlSeconds))),
        pasteDelayMs: Math.min(500, Math.max(20, Math.round(next.pasteDelayMs))),
      };
      return emitDeck();
    },
    collapseIsland: async () => {
      modeListeners.forEach((cb) => cb("compact"));
    },
    hideHud: async () => {
      modeListeners.forEach((cb) => cb("compact"));
    },
    stageDemoClipboard: async (text: string) => {
      stagedRaw = text;
      stageCurrent();
      return emitDeck();
    },
    enqueueDemoItems: async (items: string[]) => {
      for (const item of items) {
        if (queue.length < 50) queue.push(makeEntry(item));
      }
      return emitDeck();
    },
    onHudMode: async (cb) => {
      modeListeners.add(cb);
      return () => modeListeners.delete(cb);
    },
    onDeckUpdated: async (cb) => {
      deckListeners.add(cb);
      return () => deckListeners.delete(cb);
    },
    onToast: async (cb) => {
      toastListeners.add(cb);
      return () => toastListeners.delete(cb);
    },
  };
}

export function createBridge(): ClipChordBridge {
  return isTauriRuntime() ? createTauriBridge() : createPreviewBridge();
}
