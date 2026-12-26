import { ICONS } from "../icons";
import { esc } from "../state";
import type { AppSettings, DeckSnapshot } from "../types";

export function renderSettingsLayer(
  snap: DeckSnapshot,
  draftSettings: AppSettings | null,
  settingsError: string,
): string {
  const draft = draftSettings ?? snap.settings;
  const toggleStatus = snap.shortcuts.find((s) => s.id === "toggle");
  const popStatus = snap.shortcuts.find((s) => s.id === "pop");
  const needsRecheck = snap.pasteCapability.mode === "copyOnly";

  return `
    <div class="layer layer--settings">
      <div class="hw-header">
        <div class="hw-header-left">
          <span class="mode-chip">SETTINGS</span>
          <span class="cap-status">${esc(snap.pasteCapability.platform)}</span>
        </div>
        <div class="hw-header-right">
          <button type="button" class="icon-btn" data-action="back-to-deck" title="Back (Esc)" aria-label="Back to Switchboard">${ICONS.collapse}</button>
        </div>
      </div>

      <div class="settings-grid">
        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Toggle Switchboard Chord</span>
            <span class="shortcut-status-line ${toggleStatus?.registered ? "" : "shortcut-status-line--err"}">
              ${toggleStatus?.registered ? "Registered globally" : esc(toggleStatus?.error ?? "Not registered")}
            </span>
          </div>
          <input id="set-toggle-chord" class="setting-input" type="text" value="${esc(draft.toggleChord)}" aria-label="Toggle Switchboard keyboard shortcut" />
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Headless Zipper Pop Chord</span>
            <span class="shortcut-status-line ${popStatus?.registered ? "" : "shortcut-status-line--err"}">
              ${popStatus?.registered ? "Registered globally" : esc(popStatus?.error ?? "Not registered")}
            </span>
          </div>
          <input id="set-pop-chord" class="setting-input" type="text" value="${esc(draft.popChord)}" aria-label="Headless Zipper pop keyboard shortcut" />
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Secret Auto-Burn TTL</span>
            <span class="setting-desc">Best-effort RAM expiration for detected secrets (30s&ndash;3600s)</span>
          </div>
          <div class="setting-range-wrap">
            <input id="set-ttl" class="setting-range" type="range" min="30" max="3600" step="30" value="${draft.secretTtlSeconds}" aria-label="Secret auto-burn TTL in seconds" />
            <span class="setting-val" id="set-ttl-val">${draft.secretTtlSeconds}s</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Zero-Leak Secret Masking</span>
            <span class="setting-desc">Hide prefix &amp; suffix hints (••••••••••••••••) for screen-sharing</span>
          </div>
          <button type="button" id="set-strict-mask" role="switch" aria-checked="${draft.strictSecretMask}" class="switch-btn ${draft.strictSecretMask ? "switch-btn--on" : ""}">
            ${draft.strictSecretMask ? "ON" : "OFF"}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Background Clipboard Capture</span>
            <span class="setting-desc">Auto-capture copies into History &amp; arm secret burn timers</span>
          </div>
          <button type="button" id="set-watch-clipboard" role="switch" aria-checked="${draft.watchClipboard}" class="switch-btn ${draft.watchClipboard ? "switch-btn--on" : ""}">
            ${draft.watchClipboard ? "ON" : "OFF"}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Synthetic Auto-Paste</span>
            <span class="setting-desc">${esc(snap.pasteCapability.reason ?? "Writes clipboard, hides HUD, sends Ctrl/Cmd+V")}</span>
          </div>
          <div class="setting-inline-controls">
            ${needsRecheck ? `<button type="button" class="mini-action" data-action="refresh-capability" title="Re-check OS paste permission">Re-check</button>` : ""}
            <button type="button" id="set-autopaste" role="switch" aria-checked="${draft.autoPaste}" class="switch-btn ${draft.autoPaste ? "switch-btn--on" : ""}">
              ${draft.autoPaste ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Focus Restore Delay</span>
            <span class="setting-desc">Wait after hide before injecting paste chord</span>
          </div>
          <div class="setting-range-wrap">
            <input id="set-delay" class="setting-range" type="range" min="20" max="500" step="10" value="${draft.pasteDelayMs}" aria-label="Focus restore delay in milliseconds" />
            <span class="setting-val" id="set-delay-val">${draft.pasteDelayMs}ms</span>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Reduced Motion</span>
            <span class="setting-desc">Disable Dynamic Island spring morph &amp; pulse animations</span>
          </div>
          <button type="button" id="set-reduced-motion" role="switch" aria-checked="${draft.reducedMotion}" class="switch-btn ${draft.reducedMotion ? "switch-btn--on" : ""}">
            ${draft.reducedMotion ? "ON" : "OFF"}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-meta">
            <span class="setting-title">Deck Portability</span>
            <span class="setting-desc">Non-secret slots &amp; history backup JSON (secrets excluded)</span>
          </div>
          <div class="setting-inline-controls">
            <button type="button" class="mini-action mini-action--icon-text" data-action="export-deck">${ICONS.download}<span>Export</span></button>
            <button type="button" class="mini-action mini-action--icon-text" data-action="import-deck">${ICONS.upload}<span>Import</span></button>
            <input id="deck-import-file" type="file" accept=".json,application/json" hidden />
          </div>
        </div>
      </div>

      <div class="settings-error" role="alert">${esc(settingsError)}</div>

      <div class="settings-footer">
        <button type="button" class="btn-danger-ghost" data-action="burn-all" ${snap.secretCount === 0 ? "disabled" : ""}>Burn All Secrets (${snap.secretCount})</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn-ghost" data-action="back-to-deck">Cancel</button>
          <button type="button" class="btn-primary" id="set-save">Save Settings</button>
        </div>
      </div>
    </div>
  `;
}
