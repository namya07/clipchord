import { ICONS } from "../icons";
import { esc, type PaletteItem } from "../state";

export interface PaletteViewState {
  query: string;
  cursor: number;
}

export function renderPaletteRowsHtml(items: PaletteItem[], cursor: number): string {
  if (items.length === 0) {
    return `<div class="empty-panel">No matching actions, transforms, or clips.</div>`;
  }
  return items
    .map(
      (item, idx) => `
        <button type="button" role="option" aria-selected="${idx === cursor}" class="palette-row ${idx === cursor ? "palette-row--active" : ""}" data-palette-idx="${idx}">
          <span class="palette-group palette-group--${item.accent ?? "neutral"}">${item.group}</span>
          <span class="palette-text">
            <span class="palette-title">${esc(item.title)}</span>
            <span class="palette-sub">${esc(item.subtitle)}</span>
          </span>
        </button>
      `,
    )
    .join("");
}

export function renderPaletteLayer(items: PaletteItem[], ui: PaletteViewState): string {
  const safeCursor = Math.min(ui.cursor, Math.max(0, items.length - 1));
  return `
    <div class="layer layer--palette">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">COMMAND PALETTE</span>
          <span class="cap-status">↑↓ Enter · Esc</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="back-to-deck">Back</button>
        </div>
      </div>

      <div class="search-well">
        <span class="search-icon">${ICONS.search}</span>
        <input id="palette-input" class="search-input" type="text" value="${esc(ui.query)}" placeholder="Type a command, transform (zod, yaml, b64…), slot, or clip…" aria-label="Search commands, transforms, slots, and history" />
      </div>

      <div class="scroll-list" id="palette-list" role="listbox" aria-label="Command Palette results">${renderPaletteRowsHtml(items, safeCursor)}</div>
    </div>
  `;
}
