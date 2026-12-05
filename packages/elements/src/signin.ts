import {
  describeAccount,
  describeCatalog,
  describeRows,
  type Action,
  type CatalogRow,
  type Row,
  type Sigport,
  type SigportState,
  type View,
  shortRelay,
} from '@sigport/core';
import type { IAccount } from 'applesauce-accounts';
import { LitElement, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { encode } from 'uqr';
import { icon, PATHS } from './icons.js';
import { moves, runTransition, type Animations, type Motion } from './motion.js';
import { SigportRelays } from './relays.js';
import { DEFAULT_STRINGS, type Strings } from './strings.js';
import { styles } from './styles.js';

// The relays editor is part of the panel; register it with it.
if (typeof customElements !== 'undefined' && !customElements.get('sigport-relays')) customElements.define('sigport-relays', SigportRelays);

/** `apps-limit`: a number, `auto` (fit the window) or `none`. */
export type AppsLimit = number | 'auto' | 'none';
export const appsLimitConverter = {
  fromAttribute: (value: string | null): AppsLimit | undefined => {
    if (value === null) return undefined;
    const text = value.trim().toLowerCase();
    if (text === 'auto' || text === 'none') return text;
    const number = Number(text);
    return Number.isFinite(number) && number >= 0 ? Math.floor(number) : undefined;
  },
  toAttribute: (value: AppsLimit | undefined) => (value === undefined ? null : String(value)),
};

/** `hide-apps`: every adapter's apps (`true`, or the bare attribute), or only these adapters' (a comma-separated list of ids). */
export type HideApps = boolean | string | readonly string[];
export const hideAppsConverter = {
  fromAttribute: (value: string | null): HideApps => {
    if (value === null) return false;
    const text = value.trim();
    if (text === '' || text.toLowerCase() === 'true' || text.toLowerCase() === 'hide-apps') return true;
    if (text.toLowerCase() === 'false') return false;
    return text.split(',').map((id) => id.trim()).filter(Boolean);
  },
  toAttribute: (value: HideApps) => (value === true ? '' : value === false ? null : typeof value === 'string' ? value : value.join(',')),
};

/**
 * Whether `hide-apps` hides this adapter's apps.
 *
 * @example
 * ```ts
 * appsHidden('extension', 'extension'); // true
 * appsHidden(true, 'remote'); // true
 * ```
 */
export function appsHidden(setting: HideApps | undefined, adapterId: string): boolean {
  if (setting === true) return true;
  if (!setting) return false;
  const ids = typeof setting === 'string' ? setting.split(',').map((id) => id.trim()) : setting;
  return ids.includes(adapterId);
}

/** `sides`: which rows get the square on their right. */
export type Sides = 'all' | 'disabled' | 'none';

/** Detail of the `sigport-signin` event. */
export interface SignInDetail {
  readonly account: IAccount;
}

/**
 * The sign-in panel: the ranked list, each adapter's form or pairing code,
 * and each adapter's list of apps, sliding between them.
 *
 * Give it a session with the `sigport` property, or import
 * `@sigport/elements/define` and configure it with attributes.
 *
 * @fires sigport-signin - After a sign-in. `detail.account` is the account.
 * @fires sigport-signout - After a sign-out.
 * @csspart card - The outer card.
 * @csspart row - Every row button. An adapter's row also has `row-<emphasis>` (`row-top`, `row-likely`, `row-quiet`), `row-<id>`, and `row-disabled` or `row-dashed` when they apply. App rows have `row-app`; the start-pairing row, `row-pairing`.
 * @csspart tile - Every row's icon tile. An adapter's row also has `tile-<id>`, such as `tile-extension`.
 * @csspart side - The square on the right of a row.
 * @csspart viewport - The box whose height follows the pane in view; it animates between heights.
 * @csspart track - The strip holding both panes; it slides.
 * @csspart pane - Each pane: also `pane-list` (the ranked list, or who is signed in) and `pane-detail` (an adapter's screen).
 * @fires sigport-transition - Before each animation, cancelable: see `TransitionDetail`. `preventDefault()` skips the built-in one.
 * @slot account-<pubkey> - A remembered or signed-in account's name, in place of the one sigport knows.
 * @example
 * ```html
 * <sigport-signin exclude="metamask,onekey" app-name="My app"></sigport-signin>
 * ```
 */
export class SigportSignIn extends LitElement {
  static override styles = styles;

  static override properties = {
    sigport: { attribute: false },
    strings: { attribute: false },
    theme: { reflect: true },
    include: {},
    exclude: {},
    appName: { attribute: 'app-name' },
    snapId: { attribute: 'snap-id' },
    relays: {},
    namespace: {},
    bare: { type: Boolean, reflect: true },
    hideFooter: { type: Boolean, attribute: 'hide-footer' },
    compact: { type: Boolean, reflect: true },
    hideApps: { attribute: 'hide-apps', converter: hideAppsConverter },
    hideChevrons: { type: Boolean, attribute: 'hide-chevrons' },
    sides: {},
    pasteFirst: { type: Boolean, attribute: 'paste-first' },
    appsLimit: { attribute: 'apps-limit', converter: appsLimitConverter },
    appsMore: { attribute: 'apps-more' },
    manualPairing: { type: Boolean, attribute: 'manual-pairing' },
    relayTimeout: { type: Number, attribute: 'relay-timeout' },
    suggestRelays: { type: Boolean, attribute: 'suggest-relays' },
    relayMonitors: { attribute: 'relay-monitors' },
    monitorPubkeys: { attribute: 'monitor-pubkeys' },
    monitorMaxAge: { attribute: 'monitor-max-age' },
    motion: { reflect: true },
    animations: { attribute: false },
    expanded: { state: true },
    state: { state: true },
    showOthers: { state: true },
    deep: { state: true },
    settled: { state: true },
    copied: { state: true },
    opening: { state: true },
    fitted: { state: true },
    switching: { state: true },
  };

  /**
   * Makes a session from the element's attributes when none is given.
   * `@sigport/elements/define` sets it to use every built-in adapter.
   */
  static createDefault: ((element: SigportSignIn) => Sigport) | undefined;

  /** The session. Set it to share one session between components. */
  declare sigport: Sigport | undefined;
  /** Words to replace. */
  declare strings: Partial<Strings>;
  /** `light`, `dark` or `auto` (follows the system). */
  declare theme: 'light' | 'dark' | 'auto';
  /** Adapter ids to keep, comma separated. */
  declare include: string | undefined;
  /** Adapter ids to drop, comma separated. */
  declare exclude: string | undefined;
  /** How the app introduces itself to signers. */
  declare appName: string | undefined;
  /** The MetaMask Snap that holds keys. */
  declare snapId: string | undefined;
  /** Pairing relays, comma separated. */
  declare relays: string | undefined;
  /** Storage key prefix. */
  declare namespace: string | undefined;
  /** Drop the card chrome, to sit inside your own. */
  declare bare: boolean;
  declare hideFooter: boolean;
  /** A shorter layout for tight spaces: a smaller code, copy beside the relay, field labels read only by screen readers. */
  declare compact: boolean;
  /** Hide the lists of extensions and signer apps: all of them (`true`, or the bare attribute), or only these adapters' (`"extension"`, `"extension,remote"`). */
  declare hideApps: HideApps;
  /** Draw no chevron on rows that open another view. */
  declare hideChevrons: boolean;
  /** Which rows get the square on their right: `all` (the default), `disabled` (only rows that cannot be used) or `none`. */
  declare sides: Sides;
  /** In a view with both, put the paste field before the pairing code. Pair with `manual-pairing` so the code waits for a click. */
  declare pasteFirst: boolean;
  /** How many apps to list before `Show more`: a number, `auto` (as many as fit in the window, the default) or `none`. */
  declare appsLimit: AppsLimit | undefined;
  /** The words on the `Show more` button. `{count}` is the number hidden. */
  declare appsMore: string | undefined;
  /** Wait for a click before showing the remote signer's pairing code. */
  declare manualPairing: boolean;
  /** How long each pairing relay gets to answer, in ms. */
  declare relayTimeout: number | undefined;
  /** Suggest relays from relay monitors (NIP-66) when a relay is typed. */
  declare suggestRelays: boolean;
  /** Relays that carry monitor reports, comma separated. */
  declare relayMonitors: string | undefined;
  /** Only trust these monitor pubkeys (hex), comma separated. */
  declare monitorPubkeys: string | undefined;
  /** Ignore monitor reports older than this, such as `12h`. */
  declare monitorMaxAge: string | undefined;
  /** `auto` (the default) animates unless the system asks for reduced motion; `none` never animates; `full` always does. */
  declare motion: Motion;
  /**
   * Replace (a function) or turn off (`false`) each kind of animation: `slide`, `resize`, `swap`.
   * Timing comes from the `--sigport-duration` token and its per-kind overrides.
   */
  declare animations: Animations | undefined;
  declare protected expanded: ReadonlySet<string>;
  /** After a tap on the code: `trying` while the signer app should open, `missed` if the page is still in front. */
  declare protected opening: 'idle' | 'trying' | 'missed';
  /** How many apps fit, per adapter, under the `auto` limit. */
  declare protected fitted: ReadonlyMap<string, number>;
  declare protected state: SigportState | undefined;
  declare protected showOthers: boolean;
  declare protected deep: boolean;
  declare protected settled: boolean;
  declare protected copied: 'idle' | 'done' | 'failed';
  declare protected switching: boolean;

  private unsubscribe: (() => void) | undefined;
  private owned: Sigport | undefined;
  private attached: Sigport | undefined;
  private lastActive: string | null | undefined;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private lastScreen: SigportState['screen'] | undefined;
  /** The screen last received, to tell a change of screen from any other update. */
  private shownScreen: SigportState['screen'] | undefined;
  /** Set while the arriving pane is drawn and fitted out of sight, before it slides in: where the slide goes. */
  private preparing: boolean | undefined;
  /** The slide to start after the next render. */
  private slidePending = false;
  /** Bumped by every slide, so a slide that was turned back mid-way does not tidy up. */
  private generation = 0;
  /** The last template of each pane: the pane that leaves keeps showing it while it slides away. */
  private listTemplate: TemplateResult | undefined;
  private detailTemplate: TemplateResult | typeof nothing = nothing;
  /** The height the viewport is heading for, in px. */
  private targetHeight: number | undefined;
  /** Bumped by every height change, so only the last one unpins the viewport. */
  private heightRun = 0;
  private heightBusy = false;
  /** The width the panes were last measured at. */
  private paneWidth: number | undefined;
  private resizer: ResizeObserver | undefined;
  /** A pane's content to fade in after the next render. */
  private pendingSwap: { pane: 'list' | 'detail'; direction: 'forward' | 'back' } | undefined;
  /** Whether the list pane last showed who is signed in, or the ways to sign in. */
  private homeMode: 'account' | 'choose' | undefined;

  constructor() {
    super();
    this.expanded = new Set();
    this.opening = 'idle';
    this.fitted = new Map();
    this.hideApps = false;
    this.hideChevrons = false;
    this.sides = 'all';
    this.pasteFirst = false;
    this.suggestRelays = false;
    this.manualPairing = false;
    this.strings = {};
    this.theme = 'auto';
    this.bare = false;
    this.hideFooter = false;
    this.compact = false;
    this.showOthers = false;
    this.deep = false;
    this.settled = true;
    this.copied = 'idle';
    this.switching = false;
    this.motion = 'auto';
  }

  private get t(): Strings {
    return { ...DEFAULT_STRINGS, ...this.strings };
  }

  private readonly refit = (): void => {
    this.fitted = new Map();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    globalThis.addEventListener?.('resize', this.refit);
    // A session assigned right after the element is added wins over the default one: see willUpdate.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    globalThis.removeEventListener?.('resize', this.refit);
    clearTimeout(this.openTimer);
    this.generation += 1;
    this.resizer?.disconnect();
    this.resizer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.attached = undefined;
    this.dropOwned();
  }

  protected override willUpdate(_changed: PropertyValues<this>): void {
    if (!this.isConnected) return;
    if (this.sigport && this.sigport !== this.owned) this.dropOwned();
    if (!this.sigport && SigportSignIn.createDefault) {
      // Nobody gave this panel a session by its first render, so it makes and owns one.
      this.owned = this.sigport = SigportSignIn.createDefault(this);
      this.attach();
      return;
    }
    this.attach();
  }

  /** Destroy the session this element made itself, if it made one. Sessions passed in are never destroyed here. */
  private dropOwned(): void {
    const owned = this.owned;
    this.owned = undefined;
    if (!owned) return;
    owned.destroy();
    if (this.sigport === owned) this.sigport = undefined;
  }

  private attach(): void {
    if (this.unsubscribe && this.attached === this.sigport) return;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    const sigport = (this.attached = this.sigport);
    if (!sigport) return;
    this.state = sigport.getState();
    this.lastActive = this.state.active?.id ?? null;
    this.unsubscribe = sigport.subscribe((state) => this.receive(state));
    void sigport.detect();
  }

  private receive(state: SigportState): void {
    const active = state.active?.id ?? null;
    if (active !== this.lastActive) {
      this.lastActive = active;
      this.switching = false;
      if (state.active) this.dispatchEvent(new CustomEvent<SignInDetail>('sigport-signin', { detail: { account: state.active }, bubbles: true, composed: true }));
      else this.dispatchEvent(new CustomEvent('sigport-signout', { bubbles: true, composed: true }));
    }
    if (state.screen !== this.shownScreen) {
      const before = this.shownScreen;
      this.shownScreen = state.screen;
      this.opening = 'idle';
      this.copied = 'idle';
      const deep = state.screen.name !== 'list';
      if (deep !== (this.preparing ?? this.deep)) this.slide(deep);
      else if (deep && before && before.name !== 'list') {
        // One adapter screen to another (a view and its relays): no slide, the content fades in place.
        this.fitted = new Map();
        this.pendingSwap = { pane: 'detail', direction: state.screen.name === 'view' ? 'back' : 'forward' };
      }
      if (deep) this.lastScreen = state.screen;
    }
    this.state = state;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.observe();
    if (this.preparing !== undefined) {
      // The arriving pane is drawn but out of sight. Fit its apps first, so it slides in at its final height.
      if (this.preparing && this.fit()) return;
      const deep = this.preparing;
      this.preparing = undefined;
      this.hold();
      this.deep = deep;
      this.slidePending = true;
      return;
    }
    if (this.slidePending) {
      this.slidePending = false;
      void this.beginSlide();
      return;
    }
    const mode = this.state?.active && !this.switching ? 'account' : 'choose';
    if (this.homeMode && mode !== this.homeMode && this.settled && !this.deep) this.pendingSwap = { pane: 'list', direction: mode === 'account' ? 'forward' : 'back' };
    if (this.state) this.homeMode = mode;
    if (this.pendingSwap && this.settled) {
      const { pane, direction } = this.pendingSwap;
      this.pendingSwap = undefined;
      const element = this.renderRoot.querySelector<HTMLElement>(`.pane.${pane}`);
      if (element) void runTransition(this, 'swap', { direction, element });
    }
    this.fit();
    if (this.settled && !this.heightBusy) this.unpin();
  }

  private find<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return this.renderRoot.querySelector<T>(selector);
  }

  /** Watch both panes, so the card's height follows whichever is in view. */
  private observe(): void {
    if (this.resizer || typeof ResizeObserver === 'undefined') return;
    const panes = [...this.renderRoot.querySelectorAll<HTMLElement>('.pane.list, .pane.detail')];
    if (panes.length < 2) return;
    this.resizer = new ResizeObserver(() => this.followHeight());
    for (const pane of panes) this.resizer.observe(pane);
  }

  /** The pane in view, or the one arriving. */
  private destination(): HTMLElement | null {
    return this.find(this.deep ? '.pane.detail' : '.pane.list');
  }

  /** Content changed size: animate the card from its height now to the new one. Before a slide starts, the slide does it. */
  private followHeight(): void {
    if (this.preparing !== undefined || this.slidePending) return;
    const viewport = this.find('.viewport');
    const pane = this.destination();
    if (!viewport || !pane) return;
    const to = pane.offsetHeight;
    const width = pane.offsetWidth;
    if (!to || !width) {
      // Hidden (a closed dialog, display: none): nothing on screen to animate from. The next real measure starts afresh.
      this.targetHeight = undefined;
      return;
    }
    if (!this.targetHeight || width !== this.paneWidth) {
      // The first measure is where the card starts, and a new width (the window resized) reflows the
      // content: follow at once rather than trail behind the window.
      this.paneWidth = width;
      this.targetHeight = to;
      this.heightRun += 1;
      this.heightBusy = false;
      for (const animation of viewport.getAnimations?.() ?? []) animation.cancel();
      if (this.settled) this.unpin();
      else viewport.style.height = `${to}px`;
      return;
    }
    if (to === this.targetHeight) return;
    // Pinned or animating, the viewport shows the height on screen; otherwise it already has the new one.
    const from = viewport.style.height || viewport.getAnimations?.().length ? viewport.getBoundingClientRect().height : this.targetHeight;
    void this.resize(from, to, this.settled ? 'content' : 'slide');
  }

  /** Animate the viewport's height. It stays pinned at `to` until the last change is done and the panes have settled. */
  private async resize(from: number, to: number, cause: 'slide' | 'content'): Promise<void> {
    const viewport = this.find('.viewport');
    if (!viewport) return;
    const run = ++this.heightRun;
    this.targetHeight = to;
    for (const animation of viewport.getAnimations?.() ?? []) animation.cancel();
    viewport.style.height = `${to}px`;
    this.heightBusy = true;
    await runTransition(this, 'resize', { direction: this.deep ? 'forward' : 'back', element: viewport, from, to, cause });
    if (run !== this.heightRun) return;
    this.heightBusy = false;
    if (this.settled && this.preparing === undefined) this.unpin();
  }

  private unpin(): void {
    const viewport = this.find('.viewport');
    if (viewport?.style.height) viewport.style.height = '';
  }

  /** Stop the track where it is on screen (mid-slide when the person turns back), and keep it there until the next slide starts from it. */
  private hold(): void {
    const track = this.find('.track');
    if (!track) return;
    const running = track.getAnimations?.() ?? [];
    if (!running.length) return;
    const transform = getComputedStyle(track).transform;
    for (const animation of running) animation.cancel();
    track.style.transform = transform;
  }

  /**
   * The `auto` app limit: when the card would run past the bottom of the window,
   * list fewer apps (never under two) behind `Show more`. It only shrinks, and
   * starts again on a new screen or a resize. It measures the adapter's pane on
   * its own, so it can run before the pane slides in. Returns whether it changed the limit.
   */
  private fit(): boolean {
    if (!(this.preparing ?? this.deep) || typeof innerHeight === 'undefined') return false;
    const pane = this.find('.pane.detail');
    const list = pane?.querySelector<HTMLElement>('ul.apps');
    const card = this.find('.card');
    const viewport = this.find('.viewport');
    const adapterId = list?.dataset.adapter;
    if (!pane || !list || !card || !viewport || !adapterId || this.expanded.has(adapterId)) return false;
    const setting = this.appsLimit ?? this.sigport?.adapter(adapterId)?.catalogLimit ?? 'auto';
    if (setting !== 'auto') return false;
    const box = card.getBoundingClientRect();
    if (!box.height) return false;
    // Room from the card's top to the bottom of the window. A card that starts low on the page
    // (below the fold, or under other content) is measured as if scrolled near the top.
    const top = box.top >= 0 && box.top < innerHeight / 2 ? box.top : 16;
    // The card's own border, plus the pane: what the card will measure once this pane is the one in view.
    const needed = card.offsetHeight - viewport.offsetHeight + pane.offsetHeight;
    const overflow = needed - (innerHeight - top - 16);
    if (overflow <= 0) return false;
    const rows = [...list.querySelectorAll<HTMLElement>(':scope > li:not(.toggle)')];
    const row = rows[0]?.getBoundingClientRect().height ?? 0;
    if (!row) return false;
    const toggle = list.querySelector(':scope > li.toggle') ? 0 : 44;
    let keep = Math.max(2, rows.length - Math.ceil((overflow + toggle) / (row + 8)));
    // A list never hides a single app (the button would take its place), so hide two.
    if (rows.length - keep === 1) keep = Math.max(2, keep - 1);
    if (keep < rows.length && keep !== this.fitted.get(adapterId)) {
      this.fitted = new Map([...this.fitted, [adapterId, keep]]);
      return true;
    }
    return false;
  }

  /**
   * Go to the list or to an adapter's screen. The card keeps its height on screen
   * while the arriving pane is drawn and fitted out of sight; then the track slides
   * and the height animates together, and the pane that left is hidden.
   */
  private slide(deep: boolean): void {
    this.generation += 1;
    const viewport = this.find('.viewport');
    if (viewport) {
      const height = viewport.getBoundingClientRect().height;
      for (const animation of viewport.getAnimations?.() ?? []) animation.cancel();
      this.heightRun += 1;
      this.heightBusy = false;
      if (height) viewport.style.height = `${height}px`;
    }
    // A new screen fits its apps afresh; the screen that leaves keeps its own until it is gone.
    if (deep) this.fitted = new Map();
    this.pendingSwap = undefined;
    this.settled = false;
    this.preparing = deep;
  }

  private async beginSlide(): Promise<void> {
    const generation = this.generation;
    const deep = this.deep;
    const track = this.find('.track');
    const viewport = this.find('.viewport');
    const list = this.find('.pane.list');
    const detail = this.find('.pane.detail');
    if (!track || !viewport || !list || !detail) return this.settle(deep, generation);
    const end = deep ? 'translateX(-100%)' : 'translateX(0px)';
    const held = track.style.transform;
    const start = held && held !== 'none' ? held : held === 'none' ? 'translateX(0px)' : deep ? 'translateX(0px)' : 'translateX(-100%)';
    track.style.transform = '';
    const from = viewport.getBoundingClientRect().height;
    const to = (deep ? detail : list).offsetHeight;
    await Promise.all([
      runTransition(this, 'slide', { direction: deep ? 'forward' : 'back', element: track, panes: deep ? { from: list, to: detail } : { from: detail, to: list }, transform: { from: start, to: end } }),
      from && to ? this.resize(from, to, 'slide') : undefined,
    ]);
    this.settle(deep, generation);
  }

  /** Hide the pane that left, so the card takes the height of the one that stayed, and move focus into it. */
  private settle(deep: boolean, generation: number): void {
    if (generation !== this.generation || !this.isConnected) return;
    this.settled = true;
    void this.updateComplete.then(() => {
      if (generation !== this.generation) return;
      // Hidden (it settled in a closed dialog), there is no height yet: the next real measure starts afresh.
      this.targetHeight = this.destination()?.offsetHeight || undefined;
      // Move focus into the pane that arrived, for keyboard and screen reader users, without scrolling the page.
      const pane = this.find(deep ? '.pane.detail' : '.pane.list');
      pane?.querySelector<HTMLElement>(deep ? '.back' : 'h2')?.focus?.({ preventScroll: true });
    });
  }

  override render(): TemplateResult {
    const state = this.state;
    const t = this.t;
    if (!state || !this.sigport) return html`<div class="card" part="card"><div class="pane"><p class="looking" role="status">${t.looking}</p></div></div>`;
    // Where the panel is going: the pane that leaves keeps its last content until it is out of sight.
    const heading = this.preparing ?? this.deep;
    const moving = !this.settled;
    const home = moving && heading && this.listTemplate ? this.listTemplate : (this.listTemplate = this.renderHome(state));
    const detail = moving && !heading ? this.detailTemplate : (this.detailTemplate = this.renderDetail(state));
    const awayList = this.deep && this.settled;
    const awayDetail = !this.deep && this.settled;
    return html`
      <div class="card" part="card" aria-busy=${state.busy ? 'true' : 'false'}>
        <div class="viewport" part="viewport">
          <div class="track ${this.deep ? 'deep' : ''}" part="track">
            <section class="pane list ${awayList ? 'away' : ''}" part="pane pane-list" ?inert=${heading} aria-hidden=${heading ? 'true' : 'false'}>${home}</section>
            <section class="pane detail ${awayDetail ? 'away' : ''}" part="pane pane-detail" ?inert=${!heading} aria-hidden=${heading ? 'false' : 'true'}>${detail}</section>
          </div>
        </div>
      </div>
    `;
  }

  private renderHeader(): TemplateResult {
    const t = this.t;
    return html`<header part="header"><p class="label">${t.label}</p><h2 part="title" tabindex="-1">${t.title}</h2><p class="lede" part="lede">${t.lede}</p></header>`;
  }

  private renderHome(state: SigportState): TemplateResult {
    const t = this.t;
    const sigport = this.sigport!;
    if (state.active && !this.switching) {
      const who = describeAccount(state.active);
      return html`
        <header part="header"><p class="label">${t.signedInAs}</p><h2 part="title" tabindex="-1"><slot name="account-${state.active.pubkey}">${who.name}</slot></h2><p class="lede" part="lede">${who.via}</p></header>
        <div class="actions">
          <button type="button" class="btn primary" part="button" @click=${() => sigport.signOut()}>${t.signOut}</button>
          <button type="button" class="btn" part="button" @click=${() => (this.switching = true)}>${t.switchAccount}</button>
        </div>
        ${this.renderFooter()}
      `;
    }
    const remembered = state.accounts.filter((account) => account.id !== state.active?.id);
    const rows = describeRows(sigport, state);
    return html`
      ${this.renderHeader()}
      ${remembered.length
        ? html`<section aria-label=${t.remembered}>
            <p class="label" style="margin-bottom:8px">${t.remembered}</p>
            <ul>
              ${remembered.map((account) => {
                const who = describeAccount(account);
                return html`<li class="account">
                  <span class="words"><span class="name"><slot name="account-${account.pubkey}">${who.name}</slot></span><span class="hint">${who.via}</span></span>
                  <button type="button" class="btn" part="button" ?disabled=${state.busy} @click=${() => sigport.resume(account)}>${t.signInRemembered}</button>
                  <button type="button" class="btn quiet" part="button" aria-label="${t.forget} ${who.name}" @click=${() => sigport.forget(account)}>${t.forget}</button>
                </li>`;
              })}
            </ul>
          </section>`
        : nothing}
      ${state.status !== 'ready'
        ? html`<p class="looking" role="status">${t.looking}</p>`
        : html`<ul aria-label=${t.title} part="list">
            ${rows.shown.map((row) => this.renderRow(row, state))}
            ${rows.others.length
              ? html`<li class="toggle" part="item item-toggle">
                  <button type="button" class="more" aria-expanded=${this.showOthers ? 'true' : 'false'} @click=${() => (this.showOthers = !this.showOthers)}>
                    ${t.others} (${rows.others.length}) ${icon(this.showOthers ? PATHS.chevronUp : PATHS.chevronDown, 14)}
                  </button>
                </li>`
              : nothing}
            ${this.showOthers ? rows.others.map((row) => this.renderRow(row, state)) : nothing}
          </ul>`}
      ${!this.deep && state.error ? html`<p class="error" part="error" role="alert">${state.error}</p>` : nothing}
      ${this.renderFooter()}
    `;
  }

  private renderFooter(): TemplateResult | typeof nothing {
    if (this.hideFooter) return nothing;
    return html`<p class="foot">${this.t.footer} <a href="https://github.com/sigport/sigport" target="_blank" rel="noopener">sigport</a></p>`;
  }

  /** An icon tile. An adapter's row passes `adapter`, so a page can style one method's tile with `::part(tile-<id>)`. */
  private renderTile(row: { id: string; icon?: readonly string[] | undefined; logo?: string | undefined; label: string }, adapter = false): TemplateResult {
    const part = adapter ? `tile tile-${row.id}` : 'tile';
    if (row.logo) return html`<span class="tile logo" part=${part} aria-hidden="true"><img src=${row.logo} alt="" width="34" height="34" /></span>`;
    if (row.icon) return html`<span class="tile ${row.id}" part=${part} aria-hidden="true">${icon(row.icon)}</span>`;
    return html`<span class="tile" part=${part} aria-hidden="true">${row.label.slice(0, 1)}</span>`;
  }

  private renderRow(row: Row, state: SigportState): TemplateResult {
    const sigport = this.sigport!;
    const side = this.sides === 'none' || (this.sides === 'disabled' && row.enabled) ? undefined : row.side;
    // `::part()` takes no classes, so emphasis, adapter and state go in the part list too.
    const part = ['row', `row-${row.emphasis}`, `row-${row.id}`, ...(row.enabled ? [] : ['row-disabled']), ...(row.dashed ? ['row-dashed'] : [])].join(' ');
    // The list item is a part too, so a page that lays the list out as a grid can make a row span it.
    return html`<li part="item item-${row.emphasis}">
      <button
        type="button"
        part=${part}
        class="row ${row.emphasis} ${row.dashed ? 'dashed' : ''}"
        data-adapter=${row.id}
        ?disabled=${state.busy || !row.enabled}
        @click=${() => sigport.choose(row.id)}
      >
        ${this.renderTile(row, true)}
        <span class="words"><span class="name">${row.label}</span><span class="hint">${row.note}</span></span>
        ${row.opens && !this.hideChevrons ? html`<span class="chev" aria-hidden="true">${icon(PATHS.chevronRight, 16)}</span>` : nothing}
      </button>
      ${side
        ? side.kind === 'catalog'
          ? html`<button type="button" class="side" part="side" aria-label=${side.label} title=${side.label} @click=${() => sigport.openCatalog(row.id)}>${icon(PATHS.info)}</button>`
          : html`<a class="side" part="side" href=${side.href} target="_blank" rel="noopener noreferrer" aria-label=${side.label} title=${side.label}>${icon(PATHS[side.kind])}</a>`
        : nothing}
    </li>`;
  }

  private renderDetail(state: SigportState): TemplateResult | typeof nothing {
    const screen = state.screen.name === 'list' ? this.lastScreen : state.screen;
    if (!screen || screen.name === 'list') return nothing;
    const sigport = this.sigport!;
    const t = this.t;
    const back = html`<button type="button" class="back" @click=${() => sigport.back()}>${icon(PATHS.back)} ${t.back}</button>`;
    const error = this.deep && state.error ? html`<p class="error" part="error" role="alert">${state.error}</p>` : nothing;

    if (screen.name === 'relays') {
      const title = sigport.viewOf(screen.adapter)?.title ?? t.back;
      return html`<button type="button" class="back" @click=${() => sigport.back()}>${icon(PATHS.back)} ${title}</button>
        <header part="header"><h2 part="title">${t.relaysTitle}</h2><p class="lede" part="lede">${t.relaysLede}</p></header>
        <sigport-relays .sigport=${sigport} .strings=${this.strings}></sigport-relays>`;
    }

    if (screen.name === 'catalog') {
      const adapter = sigport.adapter(screen.adapter);
      const isExtension = adapter?.kind === 'extension';
      return html`${back}
        <header part="header"><h2 part="title">${isExtension ? t.extensionsTitle : `${adapter?.label ?? ''}: ${t.apps}`}</h2><p class="lede" part="lede">${isExtension ? t.extensionsLede : t.appsLede}</p></header>
        ${this.renderCatalog(screen.adapter, state)}
        ${error}
        <div class="recheck"><span>${t.installedRecheck}</span><button type="button" class="btn" part="button" @click=${() => sigport.recheck()}>${icon(PATHS.refresh, 16)} ${t.recheck}</button></div>`;
    }

    let view: View | undefined;
    if (screen.name === 'unlock') {
      const account = sigport.manager.getAccount(screen.account);
      view = account ? sigport.adapter(screen.adapter)?.unlock?.view?.(account) : undefined;
    } else view = sigport.viewOf(screen.adapter);
    if (!view) return back;
    const adapter = sigport.adapter(screen.adapter);
    const catalog = screen.name === 'view' && adapter?.catalog?.length && !appsHidden(this.hideApps, screen.adapter);
    const form = Boolean(view.fields?.length || view.actions?.length);
    return html`${back}
      <header part="header"><h2 part="title">${view.title}</h2>${view.lede ? html`<p class="lede" part="lede">${view.lede}</p>` : nothing}</header>
      ${this.pasteFirst && view.pairing && form
        ? html`${this.renderForm(view, state)}<div class="or">${t.orPair}</div>${this.renderPairing(view, state)}`
        : html`${view.pairing ? this.renderPairing(view, state) : nothing}
            ${view.pairing && form ? html`<div class="or">${t.orPaste}</div>` : nothing}
            ${form ? this.renderForm(view, state) : nothing}`}
      ${view.note ? html`<p class="note">${view.note}</p>` : nothing}
      ${error}
      ${catalog ? html`<p class="label" id="signer-apps" style="margin-top:4px">${t.appsTitle}</p>${this.renderCatalog(screen.adapter, state)}` : nothing}`;
  }

  private renderPairing(view: View, state: SigportState): TemplateResult {
    const t = this.t;
    const sigport = this.sigport!;
    const pairing = state.pairing;
    const changeRelays = view.pairing!.relays
      ? html`<button type="button" class="btn quiet small" part="button" @click=${() => sigport.openRelays()}>${t.changeRelays}</button>`
      : nothing;
    if (pairing && !pairing.uri) {
      // Checking relays, then making the code: hold its place so nothing moves when it arrives. The slot
      // stands in for the code, and the rows under the code are drawn but hidden, so the figure already
      // has the height it will have (the app list is fitted to the window with it).
      const relayed = Boolean(view.pairing!.relays?.length);
      return html`<figure class="qr" part="qr">
        <div class="qr-slot">
          ${pairing.checks?.length
            ? html`<ul class="checks">
                ${pairing.checks.map(
                  (check) => html`<li><span class="dot ${check.status}" aria-hidden="true"></span><code>${shortRelay(check.url)}</code><span class="ms">${check.status === 'ok' ? `${check.ms ?? ''} ms` : check.status === 'failed' ? t.noAnswer : check.status === 'checking' ? '…' : ''}</span></li>`,
                )}
              </ul>`
            : nothing}
          <p class="status" role="status"><span class="dot" aria-hidden="true"></span>${pairing.checks?.length ? t.finding : t.making}</p>
        </div>
        ${relayed
          ? html`<p class="relay-line reserve" aria-hidden="true"><span class="dot ok"></span>${t.via} <code>${shortRelay(pairing.checks?.[0]?.url ?? view.pairing!.relays![0]!)}</code><span class="chip">${t.change}</span>${this.compact ? html`<span class="chip copy">${icon(PATHS.copy, 14)}</span>` : nothing}</p>`
          : nothing}
        ${this.compact && relayed ? nothing : html`<div class="actions reserve" aria-hidden="true"><span class="btn">${icon(PATHS.copy, 16)} ${t.copy}</span></div>`}
        <p class="status reserve ${this.compact ? 'quiet' : ''}" aria-hidden="true"><span class="dot"></span>${t.waiting}</p>
      </figure>`;
    }
    if (!pairing?.uri) {
      // Shown when pairing does not start by itself, or to try again after it failed.
      return html`<ul><li>
          <button type="button" part="row row-top row-pairing" class="row top" ?disabled=${state.busy} @click=${() => sigport.startPairing()}>
            <span class="tile" part="tile" aria-hidden="true">${icon(PATHS.qr)}</span>
            <span class="words"><span class="name">${state.error ? t.tryAgain : view.pairing!.label}</span><span class="hint">${state.error ? t.tryAgainNote : t.pairingNote}</span></span>
            ${this.hideChevrons ? nothing : html`<span class="chev" aria-hidden="true">${icon(PATHS.chevronRight, 16)}</span>`}
          </button>
        </li></ul>
        ${state.error ? html`<div class="actions center">${changeRelays}</div>` : nothing}`;
    }
    const uri = pairing.uri;
    const qr = encode(uri, { ecc: 'M', border: 0 });
    const d = qr.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    const copy = async (): Promise<void> => {
      try {
        await navigator.clipboard.writeText(uri);
        this.copied = 'done';
      } catch {
        this.copied = 'failed';
      }
    };
    // The code is a link too: on a phone, tapping it hands the code to the signer app.
    const tapped = (): void => {
      this.opening = 'trying';
      clearTimeout(this.openTimer);
      this.openTimer = setTimeout(() => {
        if (this.opening === 'trying' && document.visibilityState === 'visible') this.opening = 'missed';
      }, 1500);
    };
    const viewing = state.screen.name === 'view' ? state.screen.adapter : '';
    const signerApps = sigport.adapter(viewing)?.catalog?.length && !appsHidden(this.hideApps, viewing);
    return html`<figure class="qr" part="qr">
      <a class="qr-code" part="qr-code" href=${uri} aria-label=${t.openInSigner} title=${t.openInSigner} @click=${tapped}>
        ${svg`<svg viewBox="0 0 ${qr.size} ${qr.size}" role="img" aria-label="Pairing code as a QR code" shape-rendering="crispEdges"><path d=${d} fill="#000"></path></svg>`}
        <span class="tap-mark" aria-hidden="true">${icon(PATHS.tap, 16)}</span>
      </a>
      <p class="tap-hint">${t.tapToOpen}</p>
      ${pairing.relay
        ? html`<p class="relay-line" part="relay"><span class="dot ok" aria-hidden="true"></span>${t.via} <code>${shortRelay(pairing.relay)}</code><button type="button" class="chip" @click=${() => sigport.openRelays()}>${t.change}</button>${this.compact
              ? html`<button type="button" class="chip copy" aria-label=${t.copy} title=${this.copied === 'done' ? t.copied : t.copy} @click=${copy}>${icon(PATHS.copy, 14)}</button>`
              : nothing}</p>`
        : nothing}
      ${this.opening === 'trying'
        ? html`<p class="status" role="status"><span class="dot" aria-hidden="true"></span>${t.opening}</p>`
        : this.opening === 'missed'
          ? html`<p class="note opened" role="status">${t.nothingOpened} ${signerApps ? html`<a href="#signer-apps" @click=${(event: Event) => (event.preventDefault(), this.renderRoot.querySelector('#signer-apps')?.scrollIntoView({ block: 'nearest', behavior: moves(this.motion) ? 'smooth' : 'auto' }))}>${t.getSigner}</a>` : nothing} ${t.orCopy}</p>`
          : nothing}
      ${this.compact && pairing.relay
        ? nothing
        : html`<div class="actions"><button type="button" class="btn" part="button" @click=${copy}>${icon(PATHS.copy, 16)} ${this.copied === 'done' ? t.copied : t.copy}</button></div>`}
      ${this.copied === 'failed' ? html`<p class="note">${t.copyFailed}</p>` : nothing}
      <p class="status ${this.compact ? 'quiet' : ''}" role="status"><span class="dot" aria-hidden="true"></span>${t.waiting}</p>
    </figure>`;
  }

  private renderForm(view: View, state: SigportState): TemplateResult {
    const sigport = this.sigport!;
    const fields = view.fields ?? [];
    const actions = view.actions ?? [];
    const claimed = new Set(actions.flatMap((action) => action.fields ?? []));
    const drawn = new Set<string>();
    const values = (form: HTMLFormElement): Record<string, string> => Object.fromEntries([...new FormData(form).entries()].map(([key, value]) => [key, String(value)]));
    const run = (action: Action, form: HTMLFormElement | null): void => {
      if (form) void sigport.run(action.id, values(form));
    };
    const fieldsBefore = (action: Action) => {
      const names = action.fields ?? fields.filter((field) => !claimed.has(field.name)).map((field) => field.name);
      const fresh = fields.filter((field) => names.includes(field.name) && !drawn.has(field.name));
      for (const field of fresh) drawn.add(field.name);
      return fresh;
    };
    const primary = actions.find((action) => action.primary) ?? actions[0];
    // Group actions so a run of buttons with no new fields between them shares one row.
    const groups: { fields: typeof fields; actions: Action[] }[] = [];
    for (const action of actions) {
      const fresh = fieldsBefore(action);
      const last = groups.at(-1);
      if (last && !fresh.length) last.actions.push(action);
      else groups.push({ fields: [...fresh], actions: [action] });
    }
    const leftover = fields.filter((field) => !drawn.has(field.name));
    if (leftover.length) groups.unshift({ fields: leftover, actions: [] });
    return html`<form
      @submit=${(event: SubmitEvent) => {
        event.preventDefault();
        if (primary) run(primary, event.currentTarget as HTMLFormElement);
      }}
      @input=${() => this.requestUpdate()}
    >
      ${groups.map(
        (group) => html`<div class="group ${group.fields.length === 1 && group.actions.length === 1 ? 'single' : ''}">
          ${group.fields.map(
            (field) => html`<label class="field" part="field"
              ><span class="field-label">${field.label}</span><input
                part="input"
                class=${field.mono ? 'mono' : ''}
                name=${field.name}
                type=${field.type ?? 'text'}
                .value=${field.value ?? ''}
                placeholder=${field.placeholder ?? (this.compact ? field.label : '')}
                autocomplete=${field.autocomplete ?? 'off'}
                spellcheck="false"
            /></label>`,
          )}
          ${group.actions.length
            ? html`<div class="actions">
                ${group.actions.map(
                  (action) => html`<button
                    type=${action === primary ? 'submit' : 'button'}
                    part="button"
                    class="btn ${action.primary ? 'primary' : ''}"
                    ?disabled=${state.busy || !this.filled(action)}
                    @click=${(event: MouseEvent) => {
                      if (action === primary) return;
                      run(action, (event.currentTarget as HTMLElement).closest('form'));
                    }}
                  >
                    ${action.label}
                  </button>`,
                )}
              </div>`
            : nothing}
        </div>`,
      )}
    </form>`;
  }

  /** Whether the fields an action needs have something in them. */
  private filled(action: Action): boolean {
    if (!action.needs?.length) return true;
    const form = this.renderRoot.querySelector<HTMLFormElement>('.pane.detail form');
    if (!form) return false;
    return action.needs.every((name) => String(new FormData(form).get(name) ?? '').trim().length > 0);
  }

  private renderCatalog(adapterId: string, state: SigportState): TemplateResult {
    const sigport = this.sigport!;
    const setting = this.appsLimit ?? sigport.adapter(adapterId)?.catalogLimit ?? 'auto';
    // `none`, and `auto` before anything is measured, list them all, whatever the adapter's own number.
    const limit = typeof setting === 'number' ? setting : setting === 'auto' ? (this.fitted.get(adapterId) ?? Infinity) : Infinity;
    const { shown, hidden, more } = describeCatalog(sigport, adapterId, state, {
      ...(limit !== undefined ? { limit } : {}),
      expanded: this.expanded.has(adapterId),
    });
    const usable = state.availability[adapterId] === 'ready';
    const words = (this.appsMore ?? more ?? this.t.moreApps).replace('{count}', String(hidden.length));
    return html`<ul class="apps" data-adapter=${adapterId}>
      ${shown.map((app: CatalogRow) => {
        const tile = this.renderTile({ id: app.id, logo: app.logo, label: app.name });
        if (app.installed) {
          return html`<li>
            <button type="button" part="row row-top row-app${usable ? '' : ' row-disabled'}" class="row top" ?disabled=${state.busy || !usable} @click=${() => sigport.choose(adapterId)}>
              ${tile}<span class="words"><span class="name">${app.name}<span class="badge">${this.t.ready}</span></span><span class="hint">${app.platforms}</span></span>
            </button>
          </li>`;
        }
        const label = `${app.link === 'download' ? 'Get' : 'Open'} ${app.name}`;
        return html`<li>
          <a part="row row-quiet row-app" class="row quiet" href=${app.href} target="_blank" rel="noopener noreferrer">
            ${tile}<span class="words"><span class="name">${app.name}</span><span class="hint">${app.platforms}</span></span>
          </a>
          <a class="side" part="side" href=${app.href} target="_blank" rel="noopener noreferrer" aria-label=${label} title=${label}>${icon(app.link === 'download' ? PATHS.download : PATHS.open)}</a>
        </li>`;
      })}
      ${hidden.length
        ? html`<li class="toggle"><button type="button" class="more" part="more" @click=${() => (this.expanded = new Set([...this.expanded, adapterId]))}>${words} ${icon(PATHS.chevronDown, 16)}</button></li>`
        : nothing}
    </ul>`;
  }
}
