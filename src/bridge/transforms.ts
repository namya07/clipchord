import type { ContentKind, TransformMeta, TransformMode, TransformResult } from "../types";

export const TRANSFORM_REGISTRY: TransformMeta[] = [
  { mode: "RAW", label: "RAW", description: "Paste original content verbatim", primary: true },
  {
    mode: "TS",
    label: "TS",
    description: "Convert JSON object or array to TypeScript interfaces",
    primary: true,
  },
  {
    mode: "ENV",
    label: "ENV",
    description: "Flatten JSON or key/value lines into safe .env format",
    primary: true,
  },
  {
    mode: "1-LINE",
    label: "1-LINE",
    description: "Minify JSON or collapse multiline shell continuations",
    primary: true,
  },
  {
    mode: "CASE",
    label: "CASE",
    description: "Toggle snake_case and camelCase identifier tokens",
    primary: true,
  },
  { mode: "FMT", label: "FMT", description: "Validate and pretty-print JSON", primary: false },
  { mode: "ZOD", label: "ZOD", description: "Generate a Zod schema from JSON", primary: false },
  { mode: "YAML", label: "YAML", description: "Convert JSON into clean YAML", primary: false },
  { mode: "B64", label: "B64", description: "Auto encode or decode UTF-8 Base64", primary: false },
  {
    mode: "URL",
    label: "URL",
    description: "Auto percent-encode or decode URLs/components",
    primary: false,
  },
];

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "PEM Key", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { label: "Stripe Key", regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/ },
  { label: "Stripe Webhook", regex: /\bwhsec_[A-Za-z0-9]{16,}\b/ },
  { label: "Anthropic Key", regex: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/ },
  { label: "OpenAI Key", regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/ },
  {
    label: "GitHub Token",
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/,
  },
  { label: "AWS Key", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { label: "npm Token", regex: /\bnpm_[A-Za-z0-9]{20,}\b/ },
  {
    label: "JWT",
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  },
  { label: "Auth Header", regex: /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/i },
  {
    label: "DB URL",
    regex:
      /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^:\s/@]+:[^@\s]+@[^\s]+/i,
  },
  {
    label: "Env Secret",
    regex:
      /^\s*(?:export\s+)?[A-Z0-9_]*(?:API_KEY|SECRET_KEY|PRIVATE_KEY|DB_PASSWORD|CLIENT_SECRET|ACCESS_TOKEN|AUTH_TOKEN|SIGNING_SECRET|WEBHOOK_SECRET)\s*=\s*['"]?[^\s'"]{6,}/im,
  },
];

const SENSITIVE_KEYS = new Set([
  "password",
  "passwd",
  "secret",
  "clientsecret",
  "apikey",
  "accesstoken",
  "authtoken",
  "refreshtoken",
  "privatekey",
  "signingsecret",
  "webhooksecret",
  "dbpassword",
  "apitoken",
  "secretkey",
]);

const YAML_SECRET_RE =
  /^\s*(?:password|passwd|api_key|apikey|secret|secret_key|client_secret|access_token|auth_token|private_key|db_password|signing_secret|webhook_secret)\s*:\s*['"]?([^\s'"#]{6,})['"]?\s*(?:#.*)?$/gim;

const CLI_FLAG_SECRET_RE =
  /(?:--(?:password|passwd|api-key|apikey|token|secret|client-secret)(?:=|\s+))['"]?([^\s'"]{6,})/gi;

const CURL_USER_SECRET_RE = /\bcurl\b[^\n]*?\s(?:-u|--user)\s+[^\s:'"]+:([^\s'"]{4,})/gi;

const CMD_PREFIXES = [
  "$ ",
  "git ",
  "npm ",
  "npx ",
  "pnpm ",
  "yarn ",
  "cargo ",
  "docker ",
  "docker-compose ",
  "kubectl ",
  "curl ",
  "wget ",
  "ssh ",
  "scp ",
  "pip ",
  "pip3 ",
  "python ",
  "python3 ",
  "node ",
  "go ",
  "brew ",
  "apt ",
  "apt-get ",
  "sudo ",
  "make ",
  "ls ",
  "cd ",
  "grep ",
  "rg ",
  "chmod ",
];

function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    [
      "null",
      "none",
      "changeme",
      "example",
      "placeholder",
      "redacted",
      "undefined",
      "true",
      "false",
    ].includes(lower) ||
    lower.startsWith("your_") ||
    lower.startsWith("your-") ||
    trimmed.startsWith("<") ||
    trimmed.startsWith("***") ||
    trimmed.startsWith("•••")
  );
}

function scanJsonValue(value: unknown, depth: number, budget: { left: number }): boolean {
  if (depth > 8 || budget.left <= 0 || !value || typeof value !== "object") return false;
  budget.left -= 1;
  if (Array.isArray(value)) {
    return value.some((item) => scanJsonValue(item, depth + 1, budget));
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string") {
      const norm = k.toLowerCase().replace(/[_-]/g, "");
      if (SENSITIVE_KEYS.has(norm) && v.trim().length >= 6 && !isPlaceholderSecret(v)) {
        return true;
      }
    } else if (scanJsonValue(v, depth + 1, budget)) {
      return true;
    }
  }
  return false;
}

function detectJsonSecret(trimmed: string): boolean {
  if (
    !(
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    )
  ) {
    return false;
  }
  try {
    return scanJsonValue(JSON.parse(trimmed), 0, { left: 512 });
  } catch {
    return false;
  }
}

function matchesNonPlaceholder(text: string, regex: RegExp): boolean {
  regex.lastIndex = 0;
  let match = regex.exec(text);
  while (match !== null) {
    if (match[1] && !isPlaceholderSecret(match[1])) return true;
    match = regex.exec(text);
  }
  return false;
}

export function detectSecret(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const rule of SECRET_PATTERNS) {
    if (rule.regex.test(trimmed)) return rule.label;
  }
  if (detectJsonSecret(trimmed)) return "JSON Secret";
  if (matchesNonPlaceholder(trimmed, YAML_SECRET_RE)) return "YAML Secret";
  if (
    matchesNonPlaceholder(trimmed, CLI_FLAG_SECRET_RE) ||
    matchesNonPlaceholder(trimmed, CURL_USER_SECRET_RE)
  ) {
    return "CLI Secret";
  }
  return null;
}

export function maskSecret(raw: string, strict = false): string {
  if (strict) return "••••••••••••••••";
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

export function buildPreview(raw: string, isSecret: boolean, strictMask = false): string {
  if (isSecret) return maskSecret(raw, strictMask);
  const norm = raw.replace(/\r\n/g, "\n").trim();
  return norm.length <= 240 ? norm : `${norm.slice(0, 240)}…`;
}

export function classifyContent(raw: string, isSecret: boolean): ContentKind {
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
    return {
      mode: "TS",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty; expected a JSON object or array.",
      warning: null,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return {
      mode: "TS",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is not valid JSON.",
      warning: null,
    };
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
    interfaces.push(
      lines.length
        ? `export interface ${name} {\n${lines.join("\n")}\n}`
        : `export interface ${name} {}`,
    );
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
      return {
        mode: "TS",
        output: "export type Root = unknown[];",
        applied: true,
        redacted: false,
        fallbackReason: null,
        warning: null,
      };
    }
    const elem = inferUnion(parsed, "RootItem", 1);
    const root = elem.includes(" | ")
      ? `export type Root = (${elem})[];`
      : `export type Root = ${elem}[];`;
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
  return {
    mode: "TS",
    output: "",
    applied: false,
    redacted: false,
    fallbackReason: "Root JSON must be an object or array.",
    warning: null,
  };
}

function jsonToZod(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return {
      mode: "ZOD",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty; expected a JSON object or array.",
      warning: null,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return {
      mode: "ZOD",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is not valid JSON.",
      warning: null,
    };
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
    return {
      mode: "ZOD",
      output: `import { z } from "zod";\n\nexport const RootSchema = ${body};`,
      applied: true,
      redacted: false,
      fallbackReason: null,
      warning: null,
    };
  }
  if (parsed && typeof parsed === "object") {
    return {
      mode: "ZOD",
      output: `import { z } from "zod";\n\nexport const RootSchema = ${zodObj([parsed as Record<string, unknown>], 1)};`,
      applied: true,
      redacted: false,
      fallbackReason: null,
      warning: null,
    };
  }
  return {
    mode: "ZOD",
    output: "",
    applied: false,
    redacted: false,
    fallbackReason: "Root JSON must be an object or array.",
    warning: null,
  };
}

function jsonToYaml(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return {
      mode: "YAML",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return {
      mode: "YAML",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is not valid JSON.",
      warning: null,
    };
  }

  const q = (s: string): string => {
    const reserved = /^(true|false|null|yes|no|on|off|~|)$/i.test(s);
    const numeric = s !== "" && !Number.isNaN(Number(s));
    const special = /[\n:#"']|^\s|\s$|^[-*{}[\]&!%@`>|]/.test(s);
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
          if (
            item &&
            typeof item === "object" &&
            !Array.isArray(item) &&
            Object.keys(item).length
          ) {
            const entries = Object.entries(item as Record<string, unknown>);
            return entries
              .map(([k, v], idx) => {
                const nested =
                  v &&
                  typeof v === "object" &&
                  (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
                const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
                return nested
                  ? `${prefix}${yk(k)}:\n${emit(v, indent + 2)}`
                  : `${prefix}${yk(k)}: ${emit(v, indent + 2)}`;
              })
              .join("\n");
          }
          const nested = Array.isArray(item) && item.length > 0;
          return nested
            ? `${pad}-\n${emit(item, indent + 1)}`
            : `${pad}- ${emit(item, indent + 1)}`;
        })
        .join("\n");
    }
    const entries = Object.entries(val as Record<string, unknown>);
    if (!entries.length) return "{}";
    return entries
      .map(([k, v]) => {
        const nested =
          v &&
          typeof v === "object" &&
          (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
        return nested
          ? `${pad}${yk(k)}:\n${emit(v, indent + 1)}`
          : `${pad}${yk(k)}: ${emit(v, indent + 1)}`;
      })
      .join("\n");
  };

  return {
    mode: "YAML",
    output: emit(parsed, 0),
    applied: true,
    redacted: false,
    fallbackReason: null,
    warning: null,
  };
}

function sanitizeEnvKey(k: string): string {
  const cleaned = k
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  if (!cleaned) return "KEY";
  return /^\d/.test(cleaned) ? `ENV_${cleaned}` : cleaned;
}

function formatEnvVal(v: string): string {
  if (v && !/[\s#$"'\\;=]/.test(v)) return v;
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\$/g, "\\$")}"`;
}

function toEnv(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return {
      mode: "ENV",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
  const pairs: Array<[string, string]> = [];
  let parsedJson = false;
  try {
    const val = JSON.parse(t);
    parsedJson = true;
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      return {
        mode: "ENV",
        output: "",
        applied: false,
        redacted: false,
        fallbackReason: "ENV requires a JSON object or key/value lines.",
        warning: null,
      };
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
          const val = line
            .slice(eq + 1)
            .trim()
            .replace(/^(['"])(.*)\1$/, "$2");
          pairs.push([sanitizeEnvKey(line.slice(0, eq)), val]);
          continue;
        }
        const colon = line.indexOf(":");
        if (colon > 0 && !line.slice(colon).startsWith("://")) {
          const key = line.slice(0, colon).trim();
          if (/^[A-Za-z0-9_.-]+$/.test(key)) {
            const val = line
              .slice(colon + 1)
              .trim()
              .replace(/^(['"])(.*)\1$/, "$2");
            pairs.push([sanitizeEnvKey(key), val]);
          }
        }
      }
    }
  }
  if (!pairs.length) {
    return {
      mode: "ENV",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "No JSON keys or key=value / key: value pairs detected.",
      warning: null,
    };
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
  if (!t) {
    return {
      mode: "1-LINE",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      return {
        mode: "1-LINE",
        output: JSON.stringify(JSON.parse(t)),
        applied: true,
        redacted: false,
        fallbackReason: null,
        warning: null,
      };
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
    warning: hasComment
      ? "Contains `//` comments; collapsing may comment out following code."
      : null,
  };
}

function convertCase(input: string): TransformResult {
  if (!input.trim()) {
    return {
      mode: "CASE",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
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
  if (!t) {
    return {
      mode: "FMT",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty; expected valid JSON.",
      warning: null,
    };
  }
  try {
    return {
      mode: "FMT",
      output: JSON.stringify(JSON.parse(t), null, 2),
      applied: true,
      redacted: false,
      fallbackReason: null,
      warning: null,
    };
  } catch (err) {
    return {
      mode: "FMT",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: `Invalid JSON: ${String(err)}`,
      warning: null,
    };
  }
}

function base64Auto(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return {
      mode: "B64",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
  if (t.length >= 4 && t.length % 4 === 0 && /^[A-Za-z0-9+/]+=*$/.test(t)) {
    try {
      const bin = atob(t);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const hasCtrl = Array.from(text).some((ch) => {
        const code = ch.charCodeAt(0);
        return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31);
      });
      if (text && !hasCtrl) {
        return {
          mode: "B64",
          output: text,
          applied: true,
          redacted: false,
          fallbackReason: null,
          warning: "Decoded from Base64.",
        };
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
  return {
    mode: "B64",
    output: btoa(bin),
    applied: true,
    redacted: false,
    fallbackReason: null,
    warning: "Encoded to Base64.",
  };
}

function urlAuto(input: string): TransformResult {
  const t = input.trim();
  if (!t) {
    return {
      mode: "URL",
      output: "",
      applied: false,
      redacted: false,
      fallbackReason: "Input is empty.",
      warning: null,
    };
  }
  if (t.includes("%")) {
    try {
      return {
        mode: "URL",
        output: decodeURIComponent(t),
        applied: true,
        redacted: false,
        fallbackReason: null,
        warning: "URL-decoded.",
      };
    } catch {
      /* encode instead */
    }
  }
  return {
    mode: "URL",
    output: encodeURIComponent(t),
    applied: true,
    redacted: false,
    fallbackReason: null,
    warning: "URL-encoded.",
  };
}

export function applyTransform(input: string, mode: TransformMode): TransformResult {
  switch (mode) {
    case "RAW":
      return {
        mode,
        output: input,
        applied: true,
        redacted: false,
        fallbackReason: null,
        warning: null,
      };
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
