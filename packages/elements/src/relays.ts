import { relayAddress, shortRelay, type RelaySuggestion, type Sigport } from '@sigport/core';
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { icon, PATHS } from './icons.js';
import { DEFAULT_STRINGS, type Strings } from './strings.js';

interface Entry {
  readonly url: string;
  readonly status: 'checking' | 'ok' | 'failed';
  readonly ms?: number;
}

const ago = (seconds: number): string => {
  const elapsed = Math.max(0, Date.now() / 1000 - seconds);
  if (elapsed < 3600) return `${Math.max(1, Math.round(elapsed / 60))} min`;
  if (elapsed < 86400) return `${Math.round(elapsed / 3600)} h`;
  return `${Math.round(elapsed / 86400)} d`;
};

/**
 * The relays a pairing code may use: reorder, remove, add (with NIP-66
 * suggestions when the session has them), then use. Drawn inside
 * `<sigport-signin>`'s shadow root, so it shares the panel's styles.
 */
export class SigportRelays extends LitElement {
  static override properties = {
    sigport: { attribute: false },
    strings: { attribute: false },
    draft: { state: true },
    query: { state: true },
    suggestions: { state: true },
    active: { state: true },
    adding: { state: true },
    problem: { state: true },
  };

  declare sigport: Sigport | undefined;
  declare strings: Partial<Strings>;
  declare protected draft: readonly Entry[];
  declare protected query: string;
  declare protected suggestions: readonly RelaySuggestion[];
  declare protected active: number;
  declare protected adding: boolean;
  declare protected problem: string | null;

  private dragging: number | null = null;
  private lookup = 0;

  constructor() {
    super();
    this.strings = {};
    this.draft = [];
    this.query = '';
    this.suggestions = [];
    this.active = -1;
    this.adding = false;
    this.problem = null;
  }

  // The panel's shadow root styles this, so it renders in place.
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  private get t(): Strings {
    return { ...DEFAULT_STRINGS, ...this.strings };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const sigport = this.sigport;
    if (!sigport) return;
    // Start from the relays in use, with what the last check found, and check the rest.
    const known = new Map((sigport.getState().pairing?.checks ?? []).map((check) => [check.url, check]));
    this.draft = sigport.pairingRelays().map((url) => {
      const check = known.get(url);
      return check?.status === 'ok' ? { url, status: 'ok', ...(check.ms !== undefined ? { ms: check.ms } : {}) } : { url, status: 'checking' };
    });
    for (const entry of this.draft) if (entry.status === 'checking') void this.check(entry.url);
  }

  private async check(url: string): Promise<boolean> {
    const result = (await this.sigport?.checkRelay(url)) ?? { ok: false };
    this.draft = this.draft.map((entry) => (entry.url === url ? { url, status: result.ok ? 'ok' : 'failed', ...(result.ms !== undefined ? { ms: result.ms } : {}) } : entry));
    return result.ok;
  }

  private move(from: number, to: number): void {
    if (to < 0 || to >= this.draft.length || from === to) return;
    const next = [...this.draft];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry!);
    this.draft = next;
  }

  private async add(text: string): Promise<void> {
    const t = this.t;
    const url = relayAddress(text);
    if (!url) {
      this.problem = t.relayInvalid;
      return;
    }
    if (this.draft.some((entry) => entry.url === url)) {
      this.problem = t.relayDuplicate;
      return;
    }
    this.problem = null;
    this.adding = true;
    const result = (await this.sigport?.checkRelay(url)) ?? { ok: false };
    this.adding = false;
    if (!result.ok) {
      this.problem = t.relayNoAnswer.replace('{relay}', shortRelay(url));
      return;
    }
    this.draft = [...this.draft, { url, status: 'ok', ...(result.ms !== undefined ? { ms: result.ms } : {}) }];
    this.query = '';
    this.suggestions = [];
    this.active = -1;
  }

  private async type(value: string): Promise<void> {
    this.query = value;
    this.problem = null;
    this.active = -1;
    const sigport = this.sigport;
    if (!sigport?.suggestsRelays || !value.trim()) {
      this.suggestions = [];
      return;
    }
    const ask = ++this.lookup;
    const found = await sigport.suggestRelays(value, 6);
    // Only the answer to the latest keystroke counts; already listed relays are left out.
    if (ask === this.lookup) this.suggestions = found.filter((entry) => !this.draft.some((relay) => relay.url === entry.url)).slice(0, 5);
  }

  private keys(event: KeyboardEvent): void {
    const count = this.suggestions.length;
    if (event.key === 'ArrowDown' && count) {
      event.preventDefault();
      this.active = (this.active + 1) % count;
    } else if (event.key === 'ArrowUp' && count) {
      event.preventDefault();
      this.active = (this.active - 1 + count) % count;
    } else if (event.key === 'Escape') {
      this.suggestions = [];
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const picked = this.suggestions[this.active];
      void this.add(picked ? picked.url : this.query);
    }
  }

  override render(): TemplateResult {
    const t = this.t;
    const sigport = this.sigport;
    const ready = this.draft.some((entry) => entry.status === 'ok');
    return html`
      <ul class="relays" part="relays">
        ${this.draft.map(
          (entry, index) => html`<li
            class="relay-row ${index === 0 ? 'first' : ''}"
            draggable="true"
            @dragstart=${() => (this.dragging = index)}
            @dragover=${(event: DragEvent) => event.preventDefault()}
            @drop=${() => (this.dragging !== null && this.move(this.dragging, index), (this.dragging = null))}
          >
            <span class="grip" aria-hidden="true">${icon(PATHS.grip, 16)}</span>
            <code>${shortRelay(entry.url)}</code>
            <small class="relay-state ${entry.status}"><span class="dot ${entry.status}" aria-hidden="true"></span>${entry.status === 'ok' ? `${entry.ms ?? '–'} ms` : entry.status === 'failed' ? t.noAnswer : t.checking}</small>
            <span class="relay-tools">
              <button type="button" class="icon" aria-label="${t.moveUp}: ${shortRelay(entry.url)}" title=${t.moveUp} ?disabled=${index === 0} @click=${() => this.move(index, index - 1)}>${icon(PATHS.chevronUp, 16)}</button>
              <button type="button" class="icon" aria-label="${t.moveDown}: ${shortRelay(entry.url)}" title=${t.moveDown} ?disabled=${index === this.draft.length - 1} @click=${() => this.move(index, index + 1)}>${icon(PATHS.chevronDown, 16)}</button>
              <button type="button" class="icon" aria-label="${t.remove}: ${shortRelay(entry.url)}" title=${t.remove} @click=${() => (this.draft = this.draft.filter((other) => other.url !== entry.url))}>${icon(PATHS.close, 16)}</button>
            </span>
          </li>`,
        )}
      </ul>
      <form class="add-relay" @submit=${(event: Event) => (event.preventDefault(), void this.add(this.suggestions[this.active]?.url ?? this.query))}>
        <label class="field" for="relay-input">${t.addRelay}</label>
        <div class="combo">
          <input
            id="relay-input"
            part="input"
            class="mono"
            inputmode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder=${t.addRelayPlaceholder}
            role="combobox"
            aria-expanded=${this.suggestions.length ? 'true' : 'false'}
            aria-controls="relay-suggestions"
            aria-activedescendant=${this.active >= 0 ? `relay-suggestion-${this.active}` : ''}
            .value=${this.query}
            @input=${(event: InputEvent) => void this.type((event.target as HTMLInputElement).value)}
            @keydown=${(event: KeyboardEvent) => this.keys(event)}
            @focus=${() => void this.sigport?.suggestRelays('', 0)}
          />
          <button type="submit" class="btn" part="button" ?disabled=${!this.query.trim() || this.adding}>${this.adding ? t.checking : t.add}</button>
        </div>
        ${this.suggestions.length
          ? html`<div class="suggest" part="suggestions">
              <ul id="relay-suggestions" role="listbox">
                ${this.suggestions.map(
                  (entry, index) => html`<li
                    id="relay-suggestion-${index}"
                    role="option"
                    aria-selected=${index === this.active ? 'true' : 'false'}
                    class=${index === this.active ? 'active' : ''}
                    @mousedown=${(event: Event) => (event.preventDefault(), void this.add(entry.url))}
                  >
                    <code>${shortRelay(entry.url)}</code>
                    <span class="meta">${entry.name ? `${entry.name} · ` : ''}${entry.monitors === 1 ? t.seenByOne : t.seenBy.replace('{count}', String(entry.monitors))} · ${t.checkedAgo.replace('{time}', ago(entry.checkedAt))}</span>
                    ${entry.rtt !== undefined ? html`<span class="rtt">${entry.rtt} ms</span>` : nothing}
                  </li>`,
                )}
              </ul>
              <p class="source">${t.suggested}</p>
            </div>`
          : nothing}
      </form>
      ${this.problem ? html`<p class="error" part="error" role="alert">${this.problem}</p>` : nothing}
      <div class="actions">
        <button type="button" class="btn primary" part="button" ?disabled=${!ready} @click=${() => void sigport?.setPairingRelays(this.draft.map((entry) => entry.url))}>${t.useRelays}</button>
        <button type="button" class="btn quiet" part="button" @click=${() => void sigport?.setPairingRelays(null)}>${t.resetRelays}</button>
      </div>
    `;
  }
}
