import { css } from 'lit';

/**
 * The Graphite skin. Every color, radius and font is a `--sigport-*` custom
 * property, so a page restyles it from outside without touching the shadow DOM:
 *
 * ```css
 * sigport-signin { --sigport-accent: #2563eb; --sigport-radius: 16px; }
 * ```
 *
 * Inner parts are exposed with `part` for anything the properties do not reach:
 * `card`, `header`, `title`, `lede`, `row`, `tile`, `side`, `button`, `field`, `input`, `qr`, `error`.
 * Each adapter's tile is also `tile-<id>` (`::part(tile-extension)`, `::part(tile-remote)`, …), and its row
 * `row-<emphasis>`, `row-<id>`, `row-disabled`, `row-dashed` (`::part(row-top)`, `::part(row-passkey)`, …).
 */
export const styles = css`
  :host {
    --sigport-font: Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --sigport-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    --sigport-radius: 12px;
    --sigport-width: 28rem;
    --sigport-raised: #ffffff;
    --sigport-bg: #ffffff;
    --sigport-sunken: #f4f4f5;
    --sigport-ink: #18181b;
    --sigport-muted: #52525b;
    --sigport-line: #e4e4e7;
    --sigport-line-strong: #d4d4d8;
    --sigport-accent: #18181b;
    --sigport-accent-ink: #ffffff;
    --sigport-top-bg: #f4f4f5;
    --sigport-danger: #b91c1c;
    --sigport-ok: #15803d;
    --sigport-ease: cubic-bezier(0.2, 0.7, 0.2, 1);
    /* Motion. Slides and height changes take --sigport-duration; swaps and the dialog a share of it.
       Per kind: --sigport-{slide,resize,swap,dialog}-{duration,ease}. Off: motion="none". */
    --sigport-duration: 340ms;
    --sigport-hover-duration: 160ms;
    --sigport-pulse-duration: 1.4s;
    --sigport-pulse-ease: ease-in-out;
    display: block;
    width: 100%;
    max-width: var(--sigport-width);
    font-family: var(--sigport-font);
    color: var(--sigport-ink);
    -webkit-font-smoothing: antialiased;
    color-scheme: light;
  }

  :host([theme='dark']) {
    --sigport-raised: #111113;
    --sigport-bg: #18181b;
    --sigport-sunken: #27272a;
    --sigport-ink: #fafafa;
    --sigport-muted: #a1a1aa;
    --sigport-line: #27272a;
    --sigport-line-strong: #3f3f46;
    --sigport-accent: #fafafa;
    --sigport-accent-ink: #09090b;
    --sigport-top-bg: #27272a;
    --sigport-danger: #f87171;
    --sigport-ok: #4ade80;
    color-scheme: dark;
  }

  @media (prefers-color-scheme: dark) {
    :host([theme='auto']) {
      --sigport-raised: #111113;
      --sigport-bg: #18181b;
      --sigport-sunken: #27272a;
      --sigport-ink: #fafafa;
      --sigport-muted: #a1a1aa;
      --sigport-line: #27272a;
      --sigport-line-strong: #3f3f46;
      --sigport-accent: #fafafa;
      --sigport-accent-ink: #09090b;
      --sigport-top-bg: #27272a;
      --sigport-danger: #f87171;
    --sigport-ok: #4ade80;
      color-scheme: dark;
    }
  }

  * { box-sizing: border-box; }

  .card {
    background: var(--sigport-raised);
    border: 1px solid var(--sigport-line);
    border-radius: calc(var(--sigport-radius) + 4px);
    overflow: hidden;
  }
  :host([bare]) .card { background: none; border: 0; border-radius: 0; }

  .viewport { overflow: hidden; }
  /* The slide and the height are animated from script (motion.ts), so they can be retimed, replaced or turned off. */
  .track {
    display: grid;
    grid-template-columns: 100% 100%;
    align-items: start;
  }
  .track.deep { transform: translateX(-100%); }
  .pane { padding: var(--sigport-pad, clamp(20px, 5vw, 32px)); display: flex; flex-direction: column; gap: 20px; min-width: 0; }
  .pane.away { visibility: hidden; height: 0; padding-block: 0; overflow: hidden; }

  header { display: flex; flex-direction: column; gap: 8px; }
  .label { margin: 0; font-family: var(--sigport-mono); font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--sigport-muted); }
  h2 { margin: 0; font-size: 24px; line-height: 1.2; font-weight: 600; letter-spacing: -0.01em; }
  .lede, .note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--sigport-muted); }
  .lede { font-size: var(--sigport-lede-size, 14px); }
  .note { font-size: 13px; }

  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li { display: flex; gap: 8px; min-width: 0; }

  .row {
    flex: 1;
    min-width: 0;
    min-height: 60px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    color: var(--sigport-ink);
    background: var(--sigport-bg);
    border: 1px solid var(--sigport-line-strong);
    border-radius: var(--sigport-radius);
    transition: border-color var(--sigport-hover-duration) var(--sigport-ease), background var(--sigport-hover-duration) var(--sigport-ease);
  }
  .row:hover:not(:disabled) { border-color: var(--sigport-accent); }
  .row:focus-visible, .side:focus-visible, .btn:focus-visible, .back:focus-visible, .more:focus-visible, input:focus-visible {
    outline: 2px solid var(--sigport-accent);
    outline-offset: 2px;
  }
  .row.top { background: var(--sigport-top-bg); border-color: var(--sigport-accent); }
  .row.quiet { background: transparent; border-color: var(--sigport-line); }
  .row.dashed { border-style: dashed; }
  .row:disabled { opacity: 0.55; cursor: not-allowed; }

  .tile {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: calc(var(--sigport-radius) - 3px);
    display: grid;
    place-items: center;
    background: var(--sigport-sunken);
    color: var(--sigport-ink);
    font-weight: 700;
    font-size: 15px;
    overflow: hidden;
  }
  .tile img { width: 34px; height: 34px; display: block; }
  .tile.extension, .tile.passkey { background: var(--sigport-ink); color: var(--sigport-raised); }
  .tile.remote { background: var(--sigport-line-strong); }
  .tile.logo { background: none; }
  .row.top .tile:not(.extension):not(.passkey):not(.remote):not(.logo) { background: var(--sigport-raised); }

  .words { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .name { font-weight: 600; font-size: 15px; display: flex; align-items: center; gap: 8px; }
  .hint { font-size: 13px; color: var(--sigport-muted); overflow-wrap: anywhere; }
  .chev { color: var(--sigport-muted); display: grid; flex: none; }
  .badge { font-size: 11px; font-weight: 600; letter-spacing: 0.02em; padding: 2px 7px; border-radius: 999px; background: var(--sigport-accent); color: var(--sigport-accent-ink); }

  .side {
    flex: none;
    width: 60px;
    min-height: 60px;
    display: grid;
    place-items: center;
    padding: 0;
    font: inherit;
    cursor: pointer;
    color: var(--sigport-ink);
    background: var(--sigport-raised);
    border: 1px solid var(--sigport-line-strong);
    border-radius: var(--sigport-radius);
    transition: border-color var(--sigport-hover-duration) var(--sigport-ease);
  }
  .side:hover { border-color: var(--sigport-accent); }

  .toggle { justify-content: center; padding-top: 4px; }
  .more, .back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 14px;
    font: inherit;
    font-size: 14px;
    color: var(--sigport-muted);
    background: none;
    border: 0;
    border-radius: 999px;
    cursor: pointer;
  }
  .more:hover, .back:hover { color: var(--sigport-ink); }
  .back { align-self: flex-start; margin: -10px 0 -6px -12px; padding: 0 12px 0 8px; }

  form { display: grid; gap: 12px; }
  form .group { display: grid; gap: 12px; }
  .visually-hidden, :host([compact]) .field-label, :host([compact]) .status.quiet { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :host([compact]) .qr-code, :host([compact]) .qr-slot { width: min(100%, 168px); }
  :host([compact]) .qr-code > svg { padding: 10px; }
  :host([compact]) figure.qr { gap: 10px; }
  :host([compact]) form .group.single { display: flex; align-items: flex-end; gap: 8px; }
  :host([compact]) form .group.single > .field { flex: 1; }
  :host([compact]) form .group.single > .actions { margin: 0; flex-wrap: nowrap; }
  .chip.copy { display: grid; place-items: center; width: 28px; padding: 0; }
  label.field { display: grid; gap: 6px; font-size: 13px; font-weight: 500; }
  input {
    min-height: 44px;
    width: 100%;
    padding: 0 12px;
    font: inherit;
    font-size: 15px;
    color: var(--sigport-ink);
    background: var(--sigport-bg);
    border: 1px solid var(--sigport-line-strong);
    border-radius: var(--sigport-radius);
  }
  input.mono { font-family: var(--sigport-mono); font-size: 13px; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 16px;
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    color: var(--sigport-ink);
    background: var(--sigport-bg);
    border: 1px solid var(--sigport-line-strong);
    border-radius: var(--sigport-radius);
  }
  .btn.primary { color: var(--sigport-accent-ink); background: var(--sigport-accent); border-color: var(--sigport-accent); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn.quiet { border-color: transparent; background: none; color: var(--sigport-muted); }

  .or { display: flex; align-items: center; gap: 12px; font-size: 12px; color: var(--sigport-muted); }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--sigport-line); }

  figure.qr { margin: 0; display: grid; justify-items: center; gap: 12px; }
  .qr-slot { width: min(100%, 220px); aspect-ratio: 1; border: 1px solid var(--sigport-line); border-radius: var(--sigport-radius); background: var(--sigport-sunken); }
  .qr-code { position: relative; display: block; width: min(100%, 220px); border-radius: var(--sigport-radius); -webkit-tap-highlight-color: transparent; }
  .qr-code > svg { display: block; width: 100%; height: auto; padding: 12px; background: #fff; border: 1px solid var(--sigport-line); border-radius: var(--sigport-radius); }
  .qr-code:focus-visible { outline: 2px solid var(--sigport-accent); outline-offset: 3px; }
  .tap-mark { position: absolute; right: 8px; bottom: 8px; display: none; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: #18181b; color: #fff; box-shadow: 0 2px 8px rgb(0 0 0 / 0.25); }
  .tap-hint { display: none; margin: 0; font-size: 13px; font-weight: 600; }
  @media (pointer: coarse) { .tap-mark { display: grid; } .tap-hint { display: block; } }
  .relay-line { display: inline-flex; align-items: center; gap: 8px; margin: 0; padding: 4px 4px 4px 10px; font-size: 13px; color: var(--sigport-muted); border: 1px solid var(--sigport-line); border-radius: 999px; }
  .relay-line code { font: 500 12.5px var(--sigport-mono); color: var(--sigport-ink); }
  .chip { min-height: 28px; padding: 0 10px; font: inherit; font-size: 13px; font-weight: 600; color: var(--sigport-ink); background: var(--sigport-sunken); border: 0; border-radius: 999px; cursor: pointer; }
  .chip:hover { background: var(--sigport-line-strong); }
  .chip:focus-visible, .icon:focus-visible, .qr-code:focus-visible { outline: 2px solid var(--sigport-accent); outline-offset: 2px; }
  .note.opened { text-align: center; }
  .note.opened a { color: var(--sigport-ink); }
  .actions.center { justify-content: center; }
  .btn.small { min-height: 36px; font-size: 13px; }
  .qr-slot { display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: 12px; min-height: 0; overflow: hidden; }
  .reserve { visibility: hidden; }
  .checks { list-style: none; margin: 0; padding: 0 12px; display: grid; gap: 8px; width: 100%; }
  .checks li { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--sigport-muted); }
  .checks code { flex: 1; font: 500 12px var(--sigport-mono); color: var(--sigport-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .checks .ms { font: 11px var(--sigport-mono); }
  .dot.ok { background: var(--sigport-ok); animation: none; }
  .dot.failed { background: var(--sigport-danger); animation: none; }
  .dot.waiting { background: transparent; border: 1.5px solid var(--sigport-line-strong); animation: none; }
  sigport-relays { display: flex; flex-direction: column; gap: 16px; }
  .relays { gap: 8px; }
  .relay-row { align-items: center; gap: 8px; min-height: 52px; padding: 4px 4px 4px 10px; border: 1px solid var(--sigport-line-strong); border-radius: var(--sigport-radius); background: var(--sigport-bg); }
  .relay-row.first { border-color: var(--sigport-accent); }
  .relay-row .grip { color: var(--sigport-muted); display: grid; cursor: grab; }
  .relay-row code { flex: 1; min-width: 0; font: 500 13px var(--sigport-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .relay-state { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--sigport-muted); white-space: nowrap; }
  .relay-tools { display: flex; }
  .icon { width: 36px; height: 40px; display: grid; place-items: center; padding: 0; color: var(--sigport-muted); background: none; border: 0; border-radius: 10px; cursor: pointer; }
  .icon:hover:not(:disabled) { color: var(--sigport-ink); background: var(--sigport-sunken); }
  .icon:disabled { opacity: 0.35; cursor: default; }
  .add-relay { gap: 6px; }
  .add-relay .field { font-size: 13px; font-weight: 500; }
  .combo { display: flex; gap: 8px; }
  .combo input { flex: 1; }
  .suggest { margin-top: 2px; border: 1px solid var(--sigport-line-strong); border-radius: var(--sigport-radius); overflow: hidden; background: var(--sigport-bg); }
  .suggest ul { gap: 0; }
  .suggest li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; padding: 10px 14px; border-top: 1px solid var(--sigport-line); cursor: pointer; }
  .suggest li:first-child { border-top: 0; }
  .suggest li.active, .suggest li:hover { background: var(--sigport-sunken); }
  .suggest code { font: 500 13px var(--sigport-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .suggest .meta { grid-column: 1; font-size: 12px; color: var(--sigport-muted); }
  .suggest .rtt { grid-row: 1 / 3; grid-column: 2; align-self: center; font: 12px var(--sigport-mono); color: var(--sigport-muted); }
  .suggest .source { margin: 0; padding: 8px 14px; font-size: 11.5px; color: var(--sigport-muted); border-top: 1px solid var(--sigport-line); }
  .status { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0; font-size: 13px; color: var(--sigport-muted); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--sigport-muted); animation: pulse var(--sigport-pulse-duration) var(--sigport-pulse-ease) infinite; }
  @keyframes pulse { 50% { opacity: 0.25; } }
  /* motion="none" stops every animation and transition; under reduced motion only motion="full" keeps them. */
  :host([motion='none']) *, :host([motion='none']) *::before, :host([motion='none']) *::after { animation: none !important; transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :host(:not([motion='full'])) *, :host(:not([motion='full'])) *::before, :host(:not([motion='full'])) *::after { animation: none !important; transition: none !important; }
  }

  .recheck { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--sigport-muted); padding-top: 16px; border-top: 1px solid var(--sigport-line); }
  .error { margin: 0; padding: 10px 12px; font-size: 14px; color: var(--sigport-danger); background: color-mix(in srgb, var(--sigport-danger) 8%, transparent); border-radius: var(--sigport-radius); }
  .foot { margin: 0; text-align: center; font-size: 12px; color: var(--sigport-muted); }
  .foot a { color: var(--sigport-ink); text-underline-offset: 2px; }
  .account { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--sigport-line); border-radius: var(--sigport-radius); }
  .looking { margin: 0; min-height: 60px; font-size: 14px; color: var(--sigport-muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;
