import type { AccountManager, IAccount } from 'applesauce-accounts';
import { createAccounts, type StorageLike } from './accounts.js';
import { describeError } from './errors.js';
import { planSignIn } from './plan.js';
import { discoverRelays, matchRelays, probeRelay, relayAddress, type RelayProbe, type RelaySuggestion, type RelaySuggestionOptions } from './relays/index.js';
import type { ActionContext, Adapter, AppInfo, Availability, Detected, PageScope, Plan, RelayCheck, View } from './types.js';

/** Which screen the sign-in UI shows. */
export type Screen =
  | { readonly name: 'list' }
  | { readonly name: 'view'; readonly adapter: string }
  | { readonly name: 'catalog'; readonly adapter: string }
  | { readonly name: 'relays'; readonly adapter: string }
  | { readonly name: 'unlock'; readonly adapter: string; readonly account: string };

/** Everything a sign-in UI draws. Replaced, never mutated, on every change. */
export interface SigportState {
  /** `detecting` until the page has been read once. */
  readonly status: 'idle' | 'detecting' | 'ready';
  /** The ordered list, once detected. */
  readonly plan: Plan | null;
  /** Availability per adapter id. */
  readonly availability: Readonly<Record<string, Availability>>;
  /** Catalog app ids found in the page, per adapter id. */
  readonly installed: Readonly<Record<string, readonly string[]>>;
  readonly screen: Screen;
  /**
   * Pairing in progress. `uri` is `null` while relays are checked and the code
   * is made, then the code to show; `relay` is the relay it names, and
   * `checks` how each relay did.
   */
  readonly pairing: { readonly uri: string | null; readonly relay?: string; readonly checks?: readonly RelayCheck[] } | null;
  /** True while an adapter is working. */
  readonly busy: boolean;
  /** A sentence to show, after something failed. */
  readonly error: string | null;
  /** Remembered accounts, throwaways left out. */
  readonly accounts: readonly IAccount[];
  /** The signed-in account. */
  readonly active: IAccount | null;
}

/** What {@link createSigport} is told. */
export interface SigportOptions {
  /** The ways to sign in, in order. `all()` from `@sigport/core/all` gives every built-in one. */
  readonly adapters: readonly Adapter[];
  /** Keep only these adapter ids. */
  readonly include?: readonly string[];
  /** Drop these adapter ids. */
  readonly exclude?: readonly string[];
  /** How the app introduces itself to signers. */
  readonly app?: Partial<AppInfo>;
  /** Where accounts are remembered. `localStorage` by default; `null` remembers nothing. */
  readonly storage?: StorageLike | null;
  /** Storage key prefix. `sigport` by default. */
  readonly namespace?: string;
  /** Overrides for error sentences, by error code. */
  readonly messages?: Readonly<Record<string, string>>;
  /** Replace the ordering of the list. */
  readonly plan?: (detected: readonly Detected[]) => Plan;
  /** The page. `globalThis` by default. */
  readonly scope?: PageScope;
  /** How long wallets get to announce themselves, in ms. 300 by default. */
  readonly waitMs?: number;
  /** How long a relay gets to answer before the next one is tried, in ms. 4000 by default. */
  readonly relayTimeoutMs?: number;
  /** Suggest relays from relay monitors (NIP-66) wherever a relay is typed. Off by default. */
  readonly relaySuggestions?: boolean | RelaySuggestionOptions;
  /** Replace how a relay is checked. Tests pass a fake. */
  readonly probeRelay?: RelayProbe;
  /** Called after a sign-in. */
  readonly onSignIn?: (account: IAccount) => void;
  /** Called after a sign-out. */
  readonly onSignOut?: () => void;
}

/** A sign-in session: state to draw, and actions to call. Framework-free. */
export interface Sigport {
  /** The adapters in use, after `include` and `exclude`. */
  readonly adapters: readonly Adapter[];
  /** applesauce's account manager, for anything sigport does not wrap. */
  readonly manager: AccountManager;
  /** How the app introduces itself to signers. */
  readonly app: AppInfo;
  getState(): SigportState;
  /** Call `listener` after every change. Returns the unsubscribe. */
  subscribe(listener: (state: SigportState) => void): () => void;
  /** An adapter by id. */
  adapter(id: string): Adapter | undefined;
  /** An adapter's view, resolved. */
  viewOf(id: string): View | undefined;
  /** Read the page once and plan the list. Later calls return the first result. */
  detect(): Promise<Plan>;
  /** Read the page again, after the person installed something. */
  recheck(): Promise<Plan>;
  /** What a row does: sign in with one click, or open the adapter's view or catalog. */
  choose(id: string): Promise<void>;
  /** Open an adapter's list of apps. */
  openCatalog(id: string): void;
  /** Back: to the view from its relays, else to the list, stopping any pairing. */
  back(): void;
  /** The relays the open view's pairing uses: the person's own choice, or the adapter's. */
  pairingRelays(id?: string): readonly string[];
  /** Whether the person changed them. */
  pairingRelaysChanged(id?: string): boolean;
  /** Open the relays screen of the open view. */
  openRelays(): void;
  /** Use these relays for pairing, remember them, and make a new code. `null` goes back to the adapter's. */
  setPairingRelays(urls: readonly string[] | null): Promise<void>;
  /** Check one relay: whether it answers, and how fast. */
  checkRelay(url: string): Promise<{ readonly ok: boolean; readonly ms?: number }>;
  /** Whether `suggestRelays` can give anything: suggestions are turned on. */
  readonly suggestsRelays: boolean;
  /** Relays matching what was typed, from relay monitors (NIP-66). Empty when off or unavailable. */
  suggestRelays(query: string, limit?: number): Promise<readonly RelaySuggestion[]>;
  /** Run an action of the open view with the field values. */
  run(actionId: string, values?: Readonly<Record<string, string>>): Promise<void>;
  /** Show the open view's pairing code and wait for the signer. Opening a view starts it, unless its pairing sets `auto: false`. */
  startPairing(): Promise<void>;
  /** Sign in with an account made elsewhere. */
  signInWith(account: IAccount): Promise<void>;
  /** Sign in with a remembered account, unlocking it first when it must be. */
  resume(account: IAccount): Promise<void>;
  /** Sign out, keeping the account remembered. */
  signOut(): void;
  /** Forget a remembered account. */
  forget(account: IAccount): void;
  /** Clear the error. */
  dismissError(): void;
  /** Stop listening. */
  destroy(): void;
}

const THROWAWAY = 'throwaway';

/** Drop the adapters `include` and `exclude` leave out, and any repeated id. */
export function selectAdapters(adapters: readonly Adapter[], include?: readonly string[], exclude?: readonly string[]): Adapter[] {
  const seen = new Set<string>();
  return adapters.filter((adapter) => {
    if (seen.has(adapter.id)) return false;
    seen.add(adapter.id);
    if (include && !include.includes(adapter.id)) return false;
    return !exclude?.includes(adapter.id);
  });
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Make a sign-in session. Nothing touches the page until `detect` is called,
 * so it is safe to create during server rendering.
 *
 * @param options - Adapters, which to keep, and how to remember accounts.
 * @returns The session.
 * @example
 * ```ts
 * import { createSigport } from '@sigport/core';
 * import { all } from '@sigport/core/all';
 *
 * const sigport = createSigport({ adapters: all({ exclude: ['metamask'] }), app: { name: 'My app' } });
 * sigport.subscribe((state) => render(state));
 * await sigport.detect();
 * ```
 */
export function createSigport(options: SigportOptions): Sigport {
  const adapters = selectAdapters(options.adapters, options.include, options.exclude);
  const byId = new Map(adapters.map((adapter) => [adapter.id, adapter]));
  const scope = (): PageScope => options.scope ?? (globalThis as PageScope);
  const url = options.app?.url ?? (typeof location === 'undefined' ? undefined : location.origin);
  const app: AppInfo = {
    name: options.app?.name ?? 'sigport',
    ...(url ? { url } : {}),
    ...(options.app?.image ? { image: options.app.image } : {}),
  };
  for (const adapter of adapters) adapter.setup?.({ app });

  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const namespace = options.namespace ?? 'sigport';
  const manager = createAccounts({
    storage,
    namespace,
    types: adapters.flatMap((adapter) => adapter.accounts ?? []),
  });

  const remembered = (): IAccount[] => manager.accounts.filter((account) => account.type !== THROWAWAY);
  let state: SigportState = {
    status: 'idle',
    plan: null,
    availability: {},
    installed: {},
    screen: { name: 'list' },
    pairing: null,
    busy: false,
    error: null,
    accounts: remembered(),
    active: manager.active ?? null,
  };
  const listeners = new Set<(state: SigportState) => void>();
  const set = (patch: Partial<SigportState>): void => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  };

  const subscriptions = [manager.accounts$.subscribe(() => set({ accounts: remembered() })), manager.active$.subscribe((active) => set({ active: active ?? null }))];

  let controller = new AbortController();
  const context = (values: Readonly<Record<string, string>> = {}): ActionContext => ({ values, signal: controller.signal, scope: scope(), app });

  async function attempt(work: () => Promise<void>): Promise<void> {
    // The signal of this attempt: `back()` replaces the controller, so the current one would never read as aborted.
    const signal = controller.signal;
    set({ busy: true, error: null });
    try {
      await work();
    } catch (reason) {
      // Going back stopped it: the person stopped waiting, which is not an error.
      if (!signal.aborted) set({ error: describeError(reason, options.messages) });
    } finally {
      if (!signal.aborted) set({ busy: false });
    }
  }

  let detection: Promise<Plan> | null = null;
  async function read(): Promise<Plan> {
    set({ status: 'detecting' });
    const waitMs = options.waitMs ?? 300;
    const found = await Promise.all(
      adapters.map(async (adapter): Promise<Detected> => {
        let availability: Availability = 'ready';
        try {
          availability = adapter.detect ? await adapter.detect({ scope: scope(), waitMs }) : 'ready';
        } catch {
          availability = 'unsupported';
        }
        return { id: adapter.id, kind: adapter.kind, availability, ...(adapter.links ? { links: adapter.links } : {}) };
      }),
    );
    const installed: Record<string, string[]> = {};
    for (const adapter of adapters) {
      const page = scope() as Record<string, unknown>;
      const apps = (adapter.catalog ?? []).filter((entry) => (entry.detect?.global ? Boolean(page[entry.detect.global]) : false));
      if (apps.length) installed[adapter.id] = apps.map((entry) => entry.id);
    }
    const plan = (options.plan ?? planSignIn)(found);
    set({ status: 'ready', plan, availability: Object.fromEntries(found.map((entry) => [entry.id, entry.availability])), installed });
    return plan;
  }

  async function adopt(account: IAccount): Promise<void> {
    // Signing in the same way again makes a new account object for the same identity; it replaces the remembered one.
    const twin = manager.accounts.find((other) => other.id !== account.id && other.type === account.type && other.pubkey === account.pubkey);
    if (twin) manager.removeAccount(twin);
    if (!manager.getAccount(account.id)) manager.addAccount(account);
    manager.setActive(account);
    // Signed in some other way (a pasted code, say): stop waiting on the pairing code.
    stopPairing();
    set({ screen: { name: 'list' }, pairing: null });
    options.onSignIn?.(account);
  }

  const viewOf = (id: string): View | undefined => {
    const view = byId.get(id)?.view;
    return typeof view === 'function' ? view(app) : view;
  };

  const adapterOf = (account: IAccount): Adapter | undefined =>
    adapters.find((adapter) => adapter.accountTypes?.includes(account.type) || adapter.accounts?.some((type) => type.type === account.type));

  const resetController = (): void => {
    controller.abort();
    controller = new AbortController();
  };

  const relayTimeoutMs = options.relayTimeoutMs ?? 4000;
  const probe: RelayProbe = options.probeRelay ?? probeRelay;
  let suggestions: Promise<RelaySuggestion[]> | undefined;
  const suggestionsController = new AbortController();
  const relaysKey = (id: string): string => `${namespace}:pairing-relays:v1:${id}`;
  // The person's own relays, per adapter: `null` means the adapter's.
  const chosenRelays = new Map<string, readonly string[] | null>();
  const storedRelays = (id: string): readonly string[] | null => {
    if (!chosenRelays.has(id)) {
      let found: readonly string[] | null = null;
      try {
        const parsed: unknown = JSON.parse(storage?.getItem(relaysKey(id)) ?? 'null');
        if (Array.isArray(parsed)) {
          const clean = parsed.map((url) => (typeof url === 'string' ? relayAddress(url) : null)).filter((url): url is string => Boolean(url));
          if (clean.length) found = clean;
        }
      } catch {
        // Unreadable: use the adapter's relays.
      }
      chosenRelays.set(id, found);
    }
    return chosenRelays.get(id) ?? null;
  };
  const relaysFor = (id: string): readonly string[] => storedRelays(id) ?? viewOf(id)?.pairing?.relays ?? [];
  const currentAdapter = (): string | undefined => {
    const screen = state.screen;
    return screen.name === 'view' || screen.name === 'relays' ? screen.adapter : undefined;
  };

  // Pairing waits on its own signal, so a pasted code or a form can run while the code is still shown.
  let pairingController: AbortController | null = null;
  const stopPairing = (): void => {
    pairingController?.abort();
    pairingController = null;
  };

  const sigport: Sigport = {
    adapters,
    manager,
    app,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    adapter: (id) => byId.get(id),
    viewOf,
    detect() {
      detection ??= read();
      return detection;
    },
    recheck() {
      detection = read();
      return detection;
    },
    async choose(id) {
      const adapter = byId.get(id);
      if (!adapter) return;
      const usable = ['ready', 'possible'].includes(state.availability[id] ?? 'ready');
      if (!usable) {
        if (adapter.catalog?.length) sigport.openCatalog(id);
        return;
      }
      if (adapter.connect) {
        const connect = adapter.connect;
        await attempt(async () => adopt(await connect(context())));
        return;
      }
      if (adapter.view) {
        set({ screen: { name: 'view', adapter: id }, error: null });
        const pairing = viewOf(id)?.pairing;
        // Not awaited: pairing lasts until a signer answers or the person leaves.
        if (pairing && pairing.auto !== false) void sigport.startPairing();
      } else if (adapter.catalog?.length) sigport.openCatalog(id);
    },
    openCatalog(id) {
      set({ screen: { name: 'catalog', adapter: id }, error: null });
    },
    back() {
      if (state.screen.name === 'relays') {
        // From the relays screen back to its view; the pairing there keeps waiting.
        set({ screen: { name: 'view', adapter: state.screen.adapter }, error: null });
        return;
      }
      resetController();
      stopPairing();
      set({ screen: { name: 'list' }, pairing: null, error: null, busy: false });
    },
    async run(actionId, values = {}) {
      const screen = state.screen;
      if (screen.name === 'unlock') {
        const account = manager.getAccount(screen.account);
        const unlock = byId.get(screen.adapter)?.unlock;
        const action = account && unlock?.view?.(account).actions?.find((entry) => entry.id === actionId);
        if (!account || !action) return;
        await attempt(async () => {
          await action.run(context(values));
          await adopt(account);
        });
        return;
      }
      if (screen.name !== 'view') return;
      const action = viewOf(screen.adapter)?.actions?.find((entry) => entry.id === actionId);
      if (!action) return;
      await attempt(async () => {
        const account = await action.run(context(values));
        if (account) await adopt(account);
      });
    },
    async startPairing() {
      const screen = state.screen;
      if (screen.name !== 'view' && screen.name !== 'relays') return;
      const pairing = viewOf(screen.adapter)?.pairing;
      if (!pairing) return;
      stopPairing();
      const own = new AbortController();
      pairingController = own;
      const signal = own.signal;
      const relays = pairing.relays ? relaysFor(screen.adapter) : [];
      // With relays, each is checked in order; the code names the first that answers.
      let checks: RelayCheck[] = relays.map((url) => ({ url, status: 'waiting' }));
      set({ pairing: { uri: null, ...(relays.length ? { checks } : {}) }, error: null });
      const mark = (url: string, patch: Partial<RelayCheck>): void => {
        checks = checks.map((entry) => (entry.url === url ? { ...entry, ...patch } : entry));
        if (!signal.aborted) set({ pairing: { ...state.pairing, uri: state.pairing?.uri ?? null, checks } });
      };
      let next = 0;
      const reachable = async (): Promise<string | undefined> => {
        for (; next < relays.length; next++) {
          const url = relays[next]!;
          mark(url, { status: 'checking' });
          try {
            const ms = await probe(url, relayTimeoutMs, signal);
            mark(url, { status: 'ok', ms });
            next += 1;
            return url;
          } catch {
            if (signal.aborted) return undefined;
            mark(url, { status: 'failed' });
          }
        }
        return undefined;
      };
      try {
        // One pass through the list: a relay that drops moves the pairing to the next one, never back.
        for (;;) {
          const relay = relays.length ? await reachable() : undefined;
          if (signal.aborted) return;
          if (relays.length && !relay) throw new Error('unavailable:relays');
          // Each attempt has its own signal, so the signer of a lost relay is closed before the next code.
          const attempt = new AbortController();
          const stop = (): void => attempt.abort();
          signal.addEventListener('abort', stop, { once: true });
          const started = await pairing.start({ ...context(), signal: attempt.signal, ...(relay ? { relay } : {}) });
          if (signal.aborted) return;
          set({ pairing: { uri: started.uri, ...(relay ? { relay } : {}), ...(relays.length ? { checks } : {}) } });
          const outcome = await Promise.race([started.account.then((account) => ({ account })), (started.lost ?? new Promise<never>(() => undefined)).then(() => ({ lost: true as const }))]);
          if (signal.aborted) return;
          if ('account' in outcome) {
            await adopt(outcome.account);
            return;
          }
          attempt.abort();
          signal.removeEventListener('abort', stop);
          if (relay) mark(relay, { status: 'failed' });
          set({ pairing: { uri: null, checks } });
        }
      } catch (reason) {
        // Stopped on purpose (going back, or signing in another way) is not an error.
        if (!signal.aborted) set({ pairing: null, error: describeError(reason, options.messages) });
      }
    },
    pairingRelays: (id) => relaysFor(id ?? currentAdapter() ?? ''),
    pairingRelaysChanged: (id) => storedRelays(id ?? currentAdapter() ?? '') !== null,
    openRelays() {
      const screen = state.screen;
      if (screen.name === 'view' && viewOf(screen.adapter)?.pairing?.relays) set({ screen: { name: 'relays', adapter: screen.adapter }, error: null });
    },
    async setPairingRelays(urls) {
      const id = currentAdapter();
      if (!id) return;
      const key = relaysKey(id);
      const clean = urls ? [...new Set(urls.map((url) => relayAddress(url)).filter((url): url is string => Boolean(url)))] : null;
      try {
        if (clean?.length) storage?.setItem(key, JSON.stringify(clean));
        else storage?.removeItem(key);
      } catch {
        // Storage can be full or blocked; the choice then lasts this session only.
      }
      chosenRelays.set(id, clean?.length ? clean : null);
      set({ screen: { name: 'view', adapter: id }, error: null });
      // Not awaited, like opening a view: pairing lasts until a signer answers.
      void sigport.startPairing();
    },
    async checkRelay(url) {
      const address = relayAddress(url);
      if (!address) return { ok: false };
      try {
        return { ok: true, ms: await probe(address, relayTimeoutMs, new AbortController().signal) };
      } catch {
        return { ok: false };
      }
    },
    suggestsRelays: Boolean(options.relaySuggestions),
    async suggestRelays(query, limit = 5) {
      if (!options.relaySuggestions) return [];
      // Asked once per session, the first time someone types a relay.
      suggestions ??= discoverRelays(options.relaySuggestions === true ? {} : options.relaySuggestions, suggestionsController.signal);
      return matchRelays(await suggestions, query, limit);
    },
    signInWith: (account) => attempt(() => adopt(account)),
    async resume(account) {
      const adapter = adapterOf(account);
      const unlock = adapter?.unlock;
      if (!adapter || !unlock?.needs(account)) return attempt(() => adopt(account));
      // A passkey prompt needs the click that asked for it, so it runs from here.
      if (unlock.run) {
        const run = unlock.run;
        return attempt(async () => (await run(account, context()), adopt(account)));
      }
      if (unlock.view) set({ screen: { name: 'unlock', adapter: adapter.id, account: account.id }, error: null });
    },
    signOut() {
      manager.clearActive();
      options.onSignOut?.();
    },
    forget(account) {
      if (manager.active?.id === account.id) sigport.signOut();
      manager.removeAccount(account);
    },
    dismissError: () => set({ error: null }),
    destroy() {
      stopPairing();
      suggestionsController.abort();
      resetController();
      for (const subscription of subscriptions) subscription.unsubscribe();
      listeners.clear();
    },
  };
  return sigport;
}
