import { describeAccount, type Sigport, type SigportState } from '@sigport/core';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { icon, PATHS } from './icons.js';
import { SigportSignIn, appsLimitConverter, hideAppsConverter, type AppsLimit, type HideApps, type Sides } from './signin.js';
import { DEFAULT_STRINGS, type Strings } from './strings.js';
import { styles } from './styles.js';

/**
 * A sign-in button that opens the panel in a dialog, and shows who is signed
 * in afterwards. Takes the same attributes as `<sigport-signin>`.
 *
 * @fires sigport-signin - After a sign-in.
 * @fires sigport-signout - After a sign-out.
 * @example
 * ```html
 * <sigport-button app-name="My app"></sigport-button>
 * ```
 */
export class SigportButton extends LitElement {
  static override styles = [
    styles,
    css`
      :host { display: inline-block; width: auto; max-width: none; }
      dialog { padding: 0; border: 0; background: none; width: min(100vw - 24px, var(--sigport-width)); max-height: calc(100dvh - 24px); overflow: auto; color: inherit; }
      dialog::backdrop { background: rgb(9 9 11 / 0.5); }
      .close { position: absolute; top: 12px; right: 12px; z-index: 1; width: 44px; height: 44px; display: grid; place-items: center; border: 0; background: none; color: var(--sigport-muted); cursor: pointer; border-radius: 999px; }
      .close:hover { color: var(--sigport-ink); }
      .wrap { position: relative; }
    `,
  ];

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
    hideApps: { attribute: 'hide-apps', converter: hideAppsConverter },
    hideChevrons: { type: Boolean, attribute: 'hide-chevrons' },
    sides: {},
    pasteFirst: { type: Boolean, attribute: 'paste-first' },
    appsLimit: { attribute: 'apps-limit', converter: appsLimitConverter },
    relayTimeout: { type: Number, attribute: 'relay-timeout' },
    suggestRelays: { type: Boolean, attribute: 'suggest-relays' },
    relayMonitors: { attribute: 'relay-monitors' },
    monitorPubkeys: { attribute: 'monitor-pubkeys' },
    monitorMaxAge: { attribute: 'monitor-max-age' },
    appsMore: { attribute: 'apps-more' },
    manualPairing: { type: Boolean, attribute: 'manual-pairing' },
    compact: { type: Boolean },
    state: { state: true },
  };

  declare sigport: Sigport | undefined;
  declare strings: Partial<Strings>;
  declare theme: 'light' | 'dark' | 'auto';
  declare include: string | undefined;
  declare exclude: string | undefined;
  declare appName: string | undefined;
  declare snapId: string | undefined;
  declare relays: string | undefined;
  declare namespace: string | undefined;
  declare hideApps: HideApps;
  declare hideChevrons: boolean;
  declare sides: Sides;
  declare pasteFirst: boolean;
  declare appsLimit: AppsLimit | undefined;
  declare relayTimeout: number | undefined;
  declare suggestRelays: boolean;
  declare relayMonitors: string | undefined;
  declare monitorPubkeys: string | undefined;
  declare monitorMaxAge: string | undefined;
  declare appsMore: string | undefined;
  declare manualPairing: boolean;
  declare compact: boolean;
  declare protected state: SigportState | undefined;

  private unsubscribe: (() => void) | undefined;
  private owned: Sigport | undefined;
  private attached: Sigport | undefined;

  constructor() {
    super();
    this.strings = {};
    this.theme = 'auto';
    this.hideApps = false;
    this.hideChevrons = false;
    this.sides = 'all';
    this.pasteFirst = false;
    this.manualPairing = false;
    this.compact = false;
    this.suggestRelays = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.attached = undefined;
    const owned = this.owned;
    this.owned = undefined;
    if (owned) {
      owned.destroy();
      if (this.sigport === owned) this.sigport = undefined;
    }
  }

  protected override willUpdate(): void {
    if (!this.isConnected) return;
    if (this.owned && this.sigport !== this.owned) {
      this.owned.destroy();
      this.owned = undefined;
    }
    if (!this.sigport && SigportSignIn.createDefault) {
      // No session given by the first render: make one. The panel reads its configuration from an element; this one carries the same attributes.
      this.owned = this.sigport = SigportSignIn.createDefault(this as unknown as SigportSignIn);
    }
    // Follow whichever session is current, including one assigned later.
    if (this.sigport !== this.attached) {
      this.unsubscribe?.();
      this.attached = this.sigport;
      this.unsubscribe = this.sigport?.subscribe((state) => (this.state = state));
      this.state = this.sigport?.getState();
    }
  }

  /** Open the panel. */
  open(): void {
    this.renderRoot.querySelector('dialog')?.showModal();
  }

  /** Close the panel. */
  close(): void {
    this.renderRoot.querySelector('dialog')?.close();
    this.sigport?.back();
  }

  override render(): TemplateResult {
    const t = { ...DEFAULT_STRINGS, ...this.strings };
    const active = this.state?.active;
    return html`
      <button type="button" class="btn ${active ? '' : 'primary'}" part="button" @click=${() => this.open()}>
        ${active ? describeAccount(active).name : t.button}
      </button>
      <dialog part="dialog" aria-label=${t.label} @close=${() => this.sigport?.back()} @click=${(event: MouseEvent) => event.target === event.currentTarget && this.close()}>
        <div class="wrap">
          <button type="button" class="close" aria-label=${t.close} @click=${() => this.close()}>${icon(PATHS.close)}</button>
          ${this.sigport
            ? html`<sigport-signin .sigport=${this.sigport} .strings=${this.strings} theme=${this.theme} .hideApps=${this.hideApps} ?hide-chevrons=${this.hideChevrons} .sides=${this.sides} ?paste-first=${this.pasteFirst} .appsLimit=${this.appsLimit} .appsMore=${this.appsMore} ?compact=${this.compact} @sigport-signin=${() => this.close()}></sigport-signin>`
            : nothing}
        </div>
      </dialog>
    `;
  }
}
