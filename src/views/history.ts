import { ICONS } from "../icons";
import { badgeClassForKind, esc, filterHistory, HISTORY_FILTERS } from "../state";
import type { ContentKind, DeckSnapshot } from "../types";

export interface HistoryViewState {
  query: string;
  filter: "ALL" | ContentKind;
}

export function renderHistoryRowsHtml(
  snap: DeckSnapshot,
  ui: HistoryViewState,
): {
  html: string;
  count: number;
} {
  const filtered = filterHistory(snap.history, ui.query, ui.filter);
  const html =
    filtered.length === 0
      ? `<div class="empty-panel">No history entries match your filter.</div>`
      : filtered
          .map(
            (h) => `
              <div class="list-row">
                <span class="${badgeClassForKind(h.isSecret ? "SECRET" : h.kind)} list-kind">${h.isSecret ? "SECRET" : h.kind}</span>
                <span class="list-preview ${h.isSecret ? "list-preview--secret" : ""}" title="${esc(h.preview)}">${esc(h.preview.replace(/\r?\n/g, " "))}</span>
                <div class="list-actions">
                  <button type="button" class="cap-tool" data-hist-paste="${h.id}" title="Paste item" aria-label="Paste history item">${ICONS.paste}</button>
                  <button type="button" class="cap-tool" data-hist-pin="${h.id}" title="Pin to slot" aria-label="Pin history item to slot">${ICONS.pin}</button>
                  <button type="button" class="cap-tool cap-tool--danger" data-hist-del="${h.id}" title="Delete" aria-label="Delete history item">${ICONS.trash}</button>
                </div>
              </div>
            `,
          )
          .join("");
  return { html, count: filtered.length };
}

export function renderHistoryLayer(snap: DeckSnapshot, ui: HistoryViewState): string {
  const filterHtml = HISTORY_FILTERS.map(
    (f) =>
      `<button type="button" class="filter-chip ${ui.filter === f ? "filter-chip--active" : ""}" data-hist-filter="${f}" aria-pressed="${ui.filter === f}">${f}</button>`,
  ).join("");

  const { html: rowsHtml, count } = renderHistoryRowsHtml(snap, ui);

  return `
    <div class="layer layer--history">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">HISTORY · ${snap.history.length}</span>
          <span class="cap-status">Secrets stay RAM-only</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="back-to-deck">Back</button>
        </div>
      </div>

      <div class="search-well">
        <span class="search-icon">${ICONS.search}</span>
        <input id="history-search" class="search-input" type="text" value="${esc(ui.query)}" placeholder="Search clipboard history…" aria-label="Search clipboard history" />
      </div>

      <div class="filter-row" role="group" aria-label="Filter history by type">${filterHtml}</div>

      <div class="scroll-list" id="history-list">${rowsHtml}</div>

      <div class="settings-footer">
        <span class="cap-status" id="history-count">${count} shown · max 40</span>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn-danger-ghost" data-action="burn-all" ${snap.secretCount === 0 ? "disabled" : ""}>Burn Secrets (${snap.secretCount})</button>
          <button type="button" class="btn-ghost btn-ghost--xs" data-action="clear-history" ${snap.history.length === 0 ? "disabled" : ""}>Clear All</button>
        </div>
      </div>
    </div>
  `;
}
