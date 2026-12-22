import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppSettings,
  ContentKind,
  DeckSnapshot,
  PasteOutcome,
  StagedClipboardView,
  ToastEventPayload,
  TransformMeta,
  TransformMode,
  TransformResult,
} from "./types";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type HudModeEvent = "compact" | "expanded" | "settings";

export interface ClipChordBridge {
  getSnapshot(): Promise<DeckSnapshot>;
  getTransforms(): Promise<TransformMeta[]>;
  refreshStagedClipboard(): Promise<DeckSnapshot>;
  commitStagedToSlot(captureId: number, slotIndex: number): Promise<DeckSnapshot>;
  commitStagedToQueue(captureId: number): Promise<DeckSnapshot>;
  storeSlot(slotIndex: number, content: string): Promise<DeckSnapshot>;
  setSlotLabel(slotIndex: number, label: string | null): Promise<DeckSnapshot>;
  pasteSlot(slotIndex: number, transform: TransformMode): Promise<PasteOutcome>;
  popZipper(transform: TransformMode): Promise<PasteOutcome>;
  previewSlotTransform(slotIndex: number, transform: TransformMode): Promise<TransformResult>;
  toggleLockSlot(slotIndex: number): Promise<DeckSnapshot>;
  toggleSecretOverride(slotIndex: number): Promise<DeckSnapshot>;
  clearSlot(slotIndex: number): Promise<DeckSnapshot>;
  clearZipper(): Promise<DeckSnapshot>;
  burnAllSecrets(): Promise<DeckSnapshot>;
  pasteHistoryItem(id: number, transform: TransformMode): Promise<PasteOutcome>;
  pinHistoryToSlot(id: number, slotIndex: number): Promise<DeckSnapshot>;
  deleteHistoryItem(id: number): Promise<DeckSnapshot>;
  clearHistory(): Promise<DeckSnapshot>;
  updateSettings(settings: AppSettings): Promise<DeckSnapshot>;
  collapseIsland(): Promise<void>;
  hideHud(): Promise<void>;
  /** Preview-only helpers for the browser sandbox. */
  stageDemoClipboard?(text: string): Promise<DeckSnapshot>;
  enqueueDemoItems?(items: string[]): Promise<DeckSnapshot>;
  onHudMode(cb: (mode: HudModeEvent) => void): Promise<UnlistenFn>;
  onDeckUpdated(cb: (snapshot: DeckSnapshot) => void): Promise<UnlistenFn>;
  onToast(cb: (payload: ToastEventPayload) => void): Promise<UnlistenFn>;
}

const TRANSFORM_REGISTRY: TransformMeta[] = [
  { mode: "RAW", label: "RAW", description: "Paste original content verbatim", primary: true },
  { mode: "TS", label: "TS", description: "Convert JSON object or array to TypeScript interfaces", primary: true },
  { mode: "ENV", label: "ENV", description: "Flatten JSON or key/value lines into safe .env format", primary: true },
  { mode: "1-LINE", label: "1-LINE", description: "Minify JSON or collapse multiline shell continuations", primary: true },
  { mode: "CASE", label: "CASE", description: "Toggle snake_case and camelCase identifier tokens", primary: true },
  { mode: "FMT", label: "FMT", description: "Validate and pretty-print JSON", primary: false },
  { mode: "ZOD", label: "ZOD", description: "Generate a Zod schema from JSON", primary: false },
  { mode: "YAML", label: "YAML", description: "Convert JSON into clean YAML", primary: false },
  { mode: "B64", label: "B64", description: "Auto encode or decode UTF-8 Base64", primary: false },
  { mode: "URL", label: "URL", description: "Auto percent-encode or decode URLs/components", primary: false },
];

// ---------------------------------------------------------------------------
// Production Tauri v2 IPC Bridge
// ---------------------------------------------------------------------------

function createTauriBridge(): ClipChordBridge {
  return {
    getSnapshot: () => invoke<DeckSnapshot>("get_deck_snapshot"),
    getTransforms: () => invoke<TransformMeta[]>("get_transforms"),
    refreshStagedClipboard: () => invoke<DeckSnapshot>("refresh_staged_clipboard"),
    commitStagedToSlot: (captureId, slotIndex) =>
      invoke<DeckSnapshot>("commit_staged_to_slot", { captureId, slotIndex }),
    commitStagedToQueue: (captureId) =>
      invoke<DeckSnapshot>("commit_staged_to_queue", { captureId }),
    storeSlot: (slotIndex, content) =>
      invoke<DeckSnapshot>("store_slot", { slotIndex, content }),
    setSlotLabel: (slotIndex, label) =>
      invoke<DeckSnapshot>("set_slot_label", { slotIndex, label }),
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
    burnAllSecrets: () => invoke<DeckSnapshot>("burn_all_secrets"),
    pasteHistoryItem: (id, transform) =>
      invoke<PasteOutcome>("paste_history_item", { id, transform }),
    pinHistoryToSlot: (id, slotIndex) =>
      invoke<DeckSnapshot>("pin_history_to_slot", { id, slotIndex }),
    deleteHistoryItem: (id) => invoke<DeckSnapshot>("delete_history_item", { id }),
    clearHistory: () => invoke<DeckSnapshot>("clear_history"),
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

const MAX_HISTORY_LEN = 40;
const MAX_LABEL_CHARS = 20;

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

const CMD_PREFIXES = [
  "$ ", "git ", "npm ", "npx ", "pnpm ", "yarn ", "cargo ", "docker ", "docker-compose ",
  "kubectl ", "curl ", "wget ", "ssh ", "scp ", "pip ", "pip3 ", "python ", "python3 ",
  "node ", "go ", "brew ", "apt ", "apt-get ", "sudo ", "make ", "ls ", "cd ", "grep ", "rg ", "chmod ",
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
  if (!t.includes("\n") && !t.includes(" ") && /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(t)) {
    return "EMAIL";
  }
  const firstLine = (t.split(/\r?\n/)[0] ?? "").trim();
  if (CMD_PREFIXES.some((p) => firstLine.startsWith(p))) {
    return "CMD";
  }
  const upper = t.toUpperCase();
  if (
    upper.startsWith("SELECT ") ||
    upper.startsWith("INSERT ") ||
    upper.startsWith("UPDATE ") ||
    upper.startsWith("DELETE ") ||
    /\b(const|let|function|export|import|fn|pub fn|def|class|interface)\b/.test(t) ||
    t.includes("=>") ||
    t.includes("===")
  ) {
    return "CODE";
  }
  return "TEXT";
}

function sanitizeLabel(label: string | null): string | null {
  if (!label) return null;
  const cleaned = label.trim().replace(/[\r\n]+/g, " ");
  return cleaned ? cleaned.slice(0, MAX_LABEL_CHARS) : null;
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

function jsonToZod(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "ZOD", output: "", applied: false, redacted: false, fallbackReason: "Input is empty; expected a JSON object or array.", warning: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return { mode: "ZOD", output: "", applied: false, redacted: false, fallbackReason: "Input is not valid JSON.", warning: null };
  }

  const zodExpr = (vals: unknown[], depth: number): string => {
    if (!vals.length || depth > 8) return "z.unknown()";
    const types: string[] = [];
    const add = (x: string) => {
      if (!types.includes(x)) types.push(x);
    };
    const objs: Record<string, unknown>[] = [];
    const arrs: unknown[] = [];
    let emptyArr = false;
    for (const v of vals) {
      if (v === null) add("z.null()");
      else if (Array.isArray(v)) {
        if (!v.length) emptyArr = true;
        else arrs.push(...v);
      } else if (typeof v === "object") objs.push(v as Record<string, unknown>);
      else add(`z.${typeof v}()`);
    }
    if (objs.length) add(zodObj(objs, depth + 1));
    if (arrs.length) add(`z.array(${zodExpr(arrs, depth + 1)})`);
    else if (emptyArr) add("z.array(z.unknown())");
    return types.length === 1 ? types[0] : `z.union([${types.join(", ")}])`;
  };

  const zodObj = (objs: Record<string, unknown>[], depth: number): string => {
    const keys = new Map<string, unknown[]>();
    for (const obj of objs) {
      for (const [k, v] of Object.entries(obj)) {
        const list = keys.get(k) ?? [];
        list.push(v);
        keys.set(k, list);
      }
    }
    if (!keys.size) return "z.object({})";
    const pad = "  ".repeat(depth);
    const closePad = "  ".repeat(Math.max(0, depth - 1));
    const lines = Array.from(keys.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, vals]) => {
        const opt = vals.length < objs.length ? ".optional()" : "";
        return `${pad}${tsKey(k)}: ${zodExpr(vals, depth)}${opt},`;
      });
    return `z.object({\n${lines.join("\n")}\n${closePad}})`;
  };

  if (Array.isArray(parsed)) {
    const body = parsed.length ? `z.array(${zodExpr(parsed, 1)})` : "z.array(z.unknown())";
    return { mode: "ZOD", output: `import { z } from "zod";\n\nexport const RootSchema = ${body};`, applied: true, redacted: false, fallbackReason: null, warning: null };
  }
  if (parsed && typeof parsed === "object") {
    return { mode: "ZOD", output: `import { z } from "zod";\n\nexport const RootSchema = ${zodObj([parsed as Record<string, unknown>], 1)};`, applied: true, redacted: false, fallbackReason: null, warning: null };
  }
  return { mode: "ZOD", output: "", applied: false, redacted: false, fallbackReason: "Root JSON must be an object or array.", warning: null };
}

function jsonToYaml(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "YAML", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return { mode: "YAML", output: "", applied: false, redacted: false, fallbackReason: "Input is not valid JSON.", warning: null };
  }

  const q = (s: string): string => {
    const reserved = /^(true|false|null|yes|no|on|off|~|)$/i.test(s);
    const numeric = s !== "" && !Number.isNaN(Number(s));
    const special = /[\n:#"']|^\s|\s$|^[-*{}\[\]&!%@`>|]/.test(s);
    if (reserved || numeric || special) {
      return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "").replace(/\n/g, "\\n")}"`;
    }
    return s;
  };
  const yk = (k: string) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : q(k));

  const emit = (val: unknown, indent: number): string => {
    const pad = "  ".repeat(indent);
    if (val === null || val === undefined) return "null";
    if (typeof val === "boolean" || typeof val === "number") return String(val);
    if (typeof val === "string") return q(val);
    if (Array.isArray(val)) {
      if (!val.length) return "[]";
      return val
        .map((item) => {
          if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length) {
            const entries = Object.entries(item as Record<string, unknown>);
            return entries
              .map(([k, v], idx) => {
                const nested = v && typeof v === "object" && (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
                const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
                return nested ? `${prefix}${yk(k)}:\n${emit(v, indent + 2)}` : `${prefix}${yk(k)}: ${emit(v, indent + 2)}`;
              })
              .join("\n");
          }
          const nested = Array.isArray(item) && item.length > 0;
          return nested ? `${pad}-\n${emit(item, indent + 1)}` : `${pad}- ${emit(item, indent + 1)}`;
        })
        .join("\n");
    }
    const entries = Object.entries(val as Record<string, unknown>);
    if (!entries.length) return "{}";
    return entries
      .map(([k, v]) => {
        const nested = v && typeof v === "object" && (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
        return nested ? `${pad}${yk(k)}:\n${emit(v, indent + 1)}` : `${pad}${yk(k)}: ${emit(v, indent + 1)}`;
      })
      .join("\n");
  };

  return { mode: "YAML", output: emit(parsed, 0), applied: true, redacted: false, fallbackReason: null, warning: null };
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
      if (ch === "\\" && i + 1 < input.length) out += input[++i];
      else if (ch === quote) quote = null;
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

function formatJson(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "FMT", output: "", applied: false, redacted: false, fallbackReason: "Input is empty; expected valid JSON.", warning: null };
  try {
    return { mode: "FMT", output: JSON.stringify(JSON.parse(t), null, 2), applied: true, redacted: false, fallbackReason: null, warning: null };
  } catch (err) {
    return { mode: "FMT", output: "", applied: false, redacted: false, fallbackReason: `Invalid JSON: ${String(err)}`, warning: null };
  }
}

function base64Auto(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "B64", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  if (t.length >= 4 && t.length % 4 === 0 && /^[A-Za-z0-9+/]+=*$/.test(t)) {
    try {
      const bin = atob(t);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (text && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) {
        return { mode: "B64", output: text, applied: true, redacted: false, fallbackReason: null, warning: "Decoded from Base64." };
      }
    } catch {
      /* encode instead */
    }
  }
  const utf8 = new TextEncoder().encode(input);
  let bin = "";
  utf8.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return { mode: "B64", output: btoa(bin), applied: true, redacted: false, fallbackReason: null, warning: "Encoded to Base64." };
}

function urlAuto(input: string): TransformResult {
  const t = input.trim();
  if (!t) return { mode: "URL", output: "", applied: false, redacted: false, fallbackReason: "Input is empty.", warning: null };
  if (t.includes("%")) {
    try {
      return { mode: "URL", output: decodeURIComponent(t), applied: true, redacted: false, fallbackReason: null, warning: "URL-decoded." };
    } catch {
      /* encode instead */
    }
  }
  return { mode: "URL", output: encodeURIComponent(t), applied: true, redacted: false, fallbackReason: null, warning: "URL-encoded." };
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
    case "FMT":
      return formatJson(input);
    case "ZOD":
      return jsonToZod(input);
    case "YAML":
      return jsonToYaml(input);
    case "B64":
      return base64Auto(input);
    case "URL":
      return urlAuto(input);
  }
}

function createPreviewBridge(): ClipChordBridge {
  let nextId = 1;
  const alloc = () => nextId++;
  const slots: (MockEntry | null)[] = Array(9).fill(null);
  const queue: MockEntry[] = [];
  const history: MockEntry[] = [];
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
      secretType: isSecret ? detected ?? "Manual Secret" : null,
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
    recordHistory(stagedRaw);
    return view;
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
    "{\n  \"db\": { \"host\": \"127.0.0.1\", \"port\": 5432 },\n  \"app_name\": \"ClipChord Studio\"\n}",
    "DB CFG",
  );
  slots[5] = makeEntry(
    "curl -X POST \\\n  https://api.clipchord.dev/v2/deploy \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"env\":\"prod\"}'",
    "DEPLOY",
  );

  queue.push(
    makeEntry("oauth_client_88412"),
    makeEntry(["ghp", "demoTokenForPreviewOnly9941"].join("_")),
    makeEntry("https://app.clipchord.dev/oauth/callback"),
  );

  // Seed searchable history with diverse developer types
  recordHistory("dev@clipchord.dev");
  recordHistory("docker compose up -d --build");
  recordHistory("https://api.clipchord.dev/v2/webhooks/stripe");
  recordHistory(slots[0]!.content);
  recordHistory(demoStripe);
  stageCurrent();

  const toQueueView = (e: MockEntry) => ({
    id: e.id,
    preview: buildPreview(e.content, e.isSecret),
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
            preview: buildPreview(e.content, e.isSecret),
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
        slots.filter((s) => s?.isSecret).length +
        queue.filter((q) => q.isSecret).length +
        history.filter((h) => h.isSecret).length,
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
      if (slots[slotIndex]?.locked) throw new Error(`Slot ${slotIndex + 1} is locked. Unlock before overwriting.`);
      if (!stagedCapture || stagedCapture.view.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      slots[slotIndex] = makeEntry(stagedCapture.raw);
      recordHistory(stagedCapture.raw);
      return emitDeck();
    },
    commitStagedToQueue: async (captureId) => {
      if (queue.length >= 50) throw new Error("Zipper queue is full (max 50 items).");
      if (!stagedCapture || stagedCapture.view.captureId !== captureId || !stagedCapture.raw) {
        throw new Error("Staged clipboard expired or has no text.");
      }
      queue.push(makeEntry(stagedCapture.raw));
      recordHistory(stagedCapture.raw);
      return emitDeck();
    },
    storeSlot: async (slotIndex, content) => {
      if (slotIndex < 0 || slotIndex > 8) throw new Error("Slot out of range.");
      if (slots[slotIndex]?.locked) throw new Error(`Slot ${slotIndex + 1} is locked. Unlock before overwriting.`);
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
      if (stagedCapture?.view.isSecret) {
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
        previewOutput: entry.isSecret ? `[SECRET PASTED — ${maskSecret(entry.content)}]` : out,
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
        recordHistory(item);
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
