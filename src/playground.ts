import type { TransformMode } from "./types";

export interface PlaygroundHandlers {
  onToggleIsland: () => void;
  onDemoTransform: (mode: "TS" | "ZOD") => void;
  onOpenPalette: () => void;
  onToggleStrictMask: () => void;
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
            try 10 live transforms (<strong>TS, ZOD, YAML, B64&hellip;</strong>), or auto-burn secrets in RAM.
          </p>
          <div class="pg-actions" role="group" aria-label="Interactive demo scenarios">
            <button type="button" class="pg-btn pg-btn--primary" id="pg-toggle-island">Toggle Island</button>
            <button type="button" class="pg-btn" id="pg-demo-ts">JSON &rarr; TypeScript</button>
            <button type="button" class="pg-btn" id="pg-demo-zod">JSON &rarr; Zod</button>
            <button type="button" class="pg-btn" id="pg-demo-palette">Palette (⌘K)</button>
            <button type="button" class="pg-btn" id="pg-demo-mask">Zero-Leak Mask</button>
            <button type="button" class="pg-btn" id="pg-load-zipper">+3 OAuth Queue</button>
            <button type="button" class="pg-btn" id="pg-pop-zipper">Pop Zipper (Q)</button>
            <a
              class="pg-btn pg-btn--star"
              href="https://github.com/namya07/clipchord"
              target="_blank"
              rel="noopener noreferrer"
            >&#9733; Star on GitHub</a>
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
            placeholder="Try the preset scenarios above, click any keycap (1–9), press Tab to switch transforms, or click Copy on the Inspector bar to send output straight here."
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
        .querySelector("#pg-demo-ts")
        ?.addEventListener("click", () => handlers.onDemoTransform("TS"));
      container
        .querySelector("#pg-demo-zod")
        ?.addEventListener("click", () => handlers.onDemoTransform("ZOD"));
      container
        .querySelector("#pg-demo-palette")
        ?.addEventListener("click", handlers.onOpenPalette);
      container
        .querySelector("#pg-demo-mask")
        ?.addEventListener("click", handlers.onToggleStrictMask);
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
