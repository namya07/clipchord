import type { TransformMode } from "./types";

export interface PlaygroundHandlers {
  onToggleIsland: () => void;
  onStageSample: (label: string, content: string) => void;
  onLoadOAuthZipper: () => void;
  onQuickPopZipper: () => void;
}

export interface PlaygroundController {
  mount: (container: HTMLElement) => void;
  receivePaste: (output: string, source: string, mode: TransformMode) => void;
}

export function createPlayground(handlers: PlaygroundHandlers): PlaygroundController {
  let editorEl: HTMLTextAreaElement | null = null;
  let editorWrap: HTMLElement | null = null;
  let metaBadge: HTMLElement | null = null;
  let statsEl: HTMLElement | null = null;
  let flashTimer: number | null = null;

  const sampleJson = JSON.stringify(
    {
      deployment_id: "dep_84f19c",
      service: "clipchord-api",
      healthy: true,
      latency_ms: 14,
      region_meta: { primary: "bom-1", failover: null },
    },
    null,
    2,
  );

  const sampleSecret = ["sk", "proj", "previewOnlyMockToken7721aB9c"].join("-");
  const sampleSnakeSql =
    "SELECT account_id, billing_email, renewed_at\nFROM workspace_subscriptions\nWHERE auto_renew = true;";
  const sampleDocker =
    "service-name: billing-worker\nretry_count: 4\nwebhook_note: line1 with spaces";

  const updateStats = () => {
    if (!editorEl || !statsEl) return;
    const val = editorEl.value;
    const chars = val.length;
    const lines = val ? val.split(/\r?\n/).length : 0;
    statsEl.textContent = val ? `${lines} ln · ${chars} ch` : "0 ch";
  };

  return {
    mount(container: HTMLElement) {
      container.hidden = false;
      container.innerHTML = `
        <header class="pg-hero">
          <h1>ClipChord</h1>
          <p>
            A Dynamic Island hardware switchboard for your clipboard. Open the
            3&times;3 labeled keycap deck, press <strong>Ctrl/Cmd+K</strong> for the Command Palette,
            try 10 live transforms (<strong>TS, ZOD, YAML, B64&hellip;</strong>), or search RAM-first history.
          </p>
          <div class="pg-actions" role="group" aria-label="Sandbox demo actions">
            <button type="button" class="pg-btn pg-btn--primary" id="pg-toggle-island">Toggle Island</button>
            <button type="button" class="pg-btn" id="pg-stage-json">Stage JSON</button>
            <button type="button" class="pg-btn" id="pg-stage-secret">Stage Secret</button>
            <button type="button" class="pg-btn" id="pg-stage-sql">Stage SQL</button>
            <button type="button" class="pg-btn" id="pg-stage-env">Stage Config</button>
            <button type="button" class="pg-btn" id="pg-load-zipper">+3 OAuth Queue</button>
            <button type="button" class="pg-btn" id="pg-pop-zipper">Pop Zipper (Q)</button>
          </div>
        </header>

        <div class="pg-editor-wrap" id="pg-editor-wrap">
          <div class="pg-editor-head">
            <span class="pg-editor-title">
              <span class="pg-window-dots" aria-hidden="true"><span></span><span></span><span></span></span>
              <span>target-editor.ts</span>
            </span>
            <span class="pg-editor-meta">
              <span class="pg-source-pill" id="pg-meta-badge">Waiting for paste&hellip;</span>
              <span class="pg-stats" id="pg-stats">0 ch</span>
              <button type="button" class="mini-action" id="pg-clear-editor">Clear</button>
            </span>
          </div>
          <textarea
            id="pg-editor"
            class="pg-editor"
            spellcheck="false"
            aria-label="Live Paste Target Editor"
            placeholder="Open the Dynamic Island above, press Tab to pick a transform (TS, ENV, 1-LINE, CASE), then press 1–9 or Q to paste straight into this editor."
          ></textarea>
        </div>

        <div class="pg-hints" aria-label="Keyboard shortcuts">
          <span class="pg-hint-item"><span class="kbd">1&ndash;9</span> Paste slot</span>
          <span class="pg-hint-item"><span class="kbd">Shift+1&ndash;9</span> Stash</span>
          <span class="pg-hint-item"><span class="kbd">Ctrl/⌘ K</span> Palette</span>
          <span class="pg-hint-item"><span class="kbd">Tab</span> Transform</span>
          <span class="pg-hint-item"><span class="kbd">Q</span> Pop Zipper</span>
          <span class="pg-hint-item"><span class="kbd">Esc</span> Collapse</span>
        </div>
      `;

      editorEl = container.querySelector("#pg-editor");
      editorWrap = container.querySelector("#pg-editor-wrap");
      metaBadge = container.querySelector("#pg-meta-badge");
      statsEl = container.querySelector("#pg-stats");

      editorEl?.addEventListener("input", updateStats);
      container
        .querySelector("#pg-toggle-island")
        ?.addEventListener("click", handlers.onToggleIsland);
      container
        .querySelector("#pg-stage-json")
        ?.addEventListener("click", () => handlers.onStageSample("JSON Payload", sampleJson));
      container
        .querySelector("#pg-stage-secret")
        ?.addEventListener("click", () =>
          handlers.onStageSample("OpenAI Key (Demo)", sampleSecret),
        );
      container
        .querySelector("#pg-stage-sql")
        ?.addEventListener("click", () => handlers.onStageSample("SQL Query", sampleSnakeSql));
      container
        .querySelector("#pg-stage-env")
        ?.addEventListener("click", () => handlers.onStageSample("Service Config", sampleDocker));
      container
        .querySelector("#pg-load-zipper")
        ?.addEventListener("click", handlers.onLoadOAuthZipper);
      container
        .querySelector("#pg-pop-zipper")
        ?.addEventListener("click", handlers.onQuickPopZipper);
      container.querySelector("#pg-clear-editor")?.addEventListener("click", () => {
        if (editorEl) editorEl.value = "";
        if (metaBadge) metaBadge.textContent = "Cleared";
        updateStats();
      });
    },

    receivePaste(output: string, source: string, mode: TransformMode) {
      if (!editorEl || !editorWrap) return;
      const existing = editorEl.value.trimEnd();
      editorEl.value = existing ? `${existing}\n\n${output}` : output;
      editorEl.scrollTop = editorEl.scrollHeight;
      updateStats();
      if (metaBadge) {
        metaBadge.textContent = `${source} · ${mode}`;
      }
      editorWrap.classList.remove("pg-editor-wrap--flash");
      void editorWrap.offsetWidth;
      editorWrap.classList.add("pg-editor-wrap--flash");
      if (flashTimer !== null) window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => {
        editorWrap?.classList.remove("pg-editor-wrap--flash");
      }, 650);
    },
  };
}
