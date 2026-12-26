import {
  ALL_TRANSFORM_MODES,
  type ContentKind,
  type DeckSnapshot,
  type IslandState,
  type QueueItemView,
  TRANSFORM_MODES,
  type TransformMeta,
  type TransformMode,
} from "./types";

export const HISTORY_FILTERS: Array<"ALL" | ContentKind> = [
  "ALL",
  "JSON",
  "CODE",
  "CMD",
  "URL",
  "EMAIL",
  "SECRET",
];

export interface PaletteItem {
  id: string;
  group: "ACTION" | "TRANSFORM" | "SLOT" | "HISTORY";
  title: string;
  subtitle: string;
  accent?: "amber" | "sage" | "vermilion";
  run: () => Promise<void> | void;
}

export interface PaletteHandlers {
  burnAll: () => Promise<void> | void;
  openHistory: () => void;
  toggleTheme: () => Promise<void> | void;
  toggleStrictMask: () => Promise<void> | void;
  exportDeck: () => Promise<void> | void;
  refreshStaged: () => Promise<void> | void;
  clearZipper: () => Promise<void> | void;
  clearHistory: () => Promise<void> | void;
  openSettings: () => void;
  selectTransform: (mode: TransformMode, isPrimary: boolean) => Promise<void> | void;
  pasteSlot: (index: number) => Promise<void> | void;
  pasteHistory: (id: number) => Promise<void> | void;
}

export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCountdown(msRemaining: number): string {
  const secs = Math.max(0, Math.ceil(msRemaining / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function isPanelOpen(state: IslandState): boolean {
  return state === "expanded" || state === "history" || state === "palette" || state === "settings";
}

export function badgeClassForKind(kind: ContentKind): string {
  switch (kind) {
    case "SECRET":
      return "keycap-badge keycap-badge--secret";
    case "JSON":
      return "keycap-badge keycap-badge--json";
    case "CODE":
    case "CMD":
      return "keycap-badge keycap-badge--code";
    case "URL":
    case "EMAIL":
      return "keycap-badge keycap-badge--url";
    default:
      return "keycap-badge";
  }
}

export function filterHistory(
  history: QueueItemView[],
  query: string,
  filter: "ALL" | ContentKind,
): QueueItemView[] {
  const q = query.trim().toLowerCase();
  return history.filter((item) => {
    if (filter !== "ALL" && item.kind !== filter) return false;
    if (!q) return true;
    return `${item.kind} ${item.preview} ${item.secretType ?? ""}`.toLowerCase().includes(q);
  });
}

export function buildPaletteItems(
  snapshot: DeckSnapshot,
  transformRegistry: TransformMeta[],
  activeTransform: TransformMode,
  paletteQuery: string,
  handlers: PaletteHandlers,
): PaletteItem[] {
  const q = paletteQuery.trim().toLowerCase();
  const items: PaletteItem[] = [];

  const actions: PaletteItem[] = [
    {
      id: "act-burn",
      group: "ACTION",
      title: "Burn All Secrets",
      subtitle: `${snapshot.secretCount} active across slots, queue & history`,
      accent: "vermilion",
      run: handlers.burnAll,
    },
    {
      id: "act-strict-mask",
      group: "ACTION",
      title: snapshot.settings.strictSecretMask
        ? "Disable Zero-Leak Secret Masking"
        : "Enable Zero-Leak Secret Masking",
      subtitle: snapshot.settings.strictSecretMask
        ? "Restore short prefix/suffix hints"
        : "Mask all secrets to •••••••••••••••• for screen-sharing",
      accent: snapshot.settings.strictSecretMask ? "amber" : undefined,
      run: handlers.toggleStrictMask,
    },
    {
      id: "act-history",
      group: "ACTION",
      title: "Open Searchable History",
      subtitle: `${snapshot.history.length} recent clipboard entries`,
      accent: "sage",
      run: handlers.openHistory,
    },
    {
      id: "act-theme",
      group: "ACTION",
      title: `Switch to ${snapshot.settings.theme === "dark" ? "Rams Ceramic (Light)" : "Studio Carbon (Dark)"}`,
      subtitle: "Toggle hardware chassis theme",
      run: handlers.toggleTheme,
    },
    {
      id: "act-export",
      group: "ACTION",
      title: "Export Non-Secret Deck JSON",
      subtitle: "Download slots, queue & history backup (secrets excluded)",
      run: handlers.exportDeck,
    },
    {
      id: "act-refresh",
      group: "ACTION",
      title: "Refresh Staged Clipboard",
      subtitle: "Snapshot current OS clipboard into staging strip",
      run: handlers.refreshStaged,
    },
    {
      id: "act-clear-q",
      group: "ACTION",
      title: "Clear Zipper Queue",
      subtitle: `${snapshot.queue.length} queued items`,
      run: handlers.clearZipper,
    },
    {
      id: "act-clear-hist",
      group: "ACTION",
      title: "Clear History",
      subtitle: `Remove all ${snapshot.history.length} history entries`,
      run: handlers.clearHistory,
    },
    {
      id: "act-settings",
      group: "ACTION",
      title: "Open Settings",
      subtitle: "Shortcuts, secret TTL, zero-leak masking & motion",
      run: handlers.openSettings,
    },
  ];
  items.push(...actions);

  const reg = transformRegistry.length
    ? transformRegistry
    : ALL_TRANSFORM_MODES.map((m) => ({
        mode: m,
        label: m,
        description: `Switch transform dial to ${m}`,
        primary: TRANSFORM_MODES.includes(m),
      }));
  for (const meta of reg) {
    items.push({
      id: `tx-${meta.mode}`,
      group: "TRANSFORM",
      title: `Transform: ${meta.label}`,
      subtitle: meta.description,
      accent: meta.mode === activeTransform ? "amber" : undefined,
      run: () => handlers.selectTransform(meta.mode, meta.primary),
    });
  }

  for (const slot of snapshot.slots) {
    if (!slot) continue;
    const labelStr = slot.label ? ` · ${slot.label}` : "";
    items.push({
      id: `slot-${slot.index}`,
      group: "SLOT",
      title: `Slot ${slot.index + 1}${labelStr}`,
      subtitle: slot.preview.replace(/\r?\n/g, " "),
      accent: slot.isSecret ? "vermilion" : undefined,
      run: () => handlers.pasteSlot(slot.index),
    });
  }

  for (const h of snapshot.history.slice(0, 15)) {
    items.push({
      id: `hist-${h.id}`,
      group: "HISTORY",
      title: h.isSecret ? `Secret (${h.secretType ?? "MASKED"})` : h.kind,
      subtitle: h.preview.replace(/\r?\n/g, " "),
      accent: h.isSecret ? "vermilion" : undefined,
      run: () => handlers.pasteHistory(h.id),
    });
  }

  if (!q) return items.slice(0, 14);
  return items
    .filter((item) => `${item.group} ${item.title} ${item.subtitle}`.toLowerCase().includes(q))
    .slice(0, 14);
}
