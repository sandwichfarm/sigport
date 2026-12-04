import type { AccountManager, IAccount } from 'applesauce-accounts';
import { createAccounts, type StorageLike } from './accounts.js';
import { describeError } from './errors.js';
import { planSignIn } from './plan.js';
import type { ActionContext, Adapter, AppInfo, Availability, Detected, PageScope, Plan, View } from './types.js';

/** Which screen the sign-in UI shows. */
export type Screen =
  | { readonly name: 'list' }
  | { readonly name: 'view'; readonly adapter: string }
  | { readonly name: 'catalog'; readonly adapter: string }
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
  /** Pairing in progress: `uri` is `null` while the code is being made, then the code to show. */
  readonly pairing: { readonly uri: string | null } | null;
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
  /** Back to the list, stopping any pairing. */
  back(): void;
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
 * const sigport = createSigport({ adapters: all({ exclude: ['okx'] }), app: { name: 'My app' } });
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

  const manager = createAccounts({
    storage: options.storage === undefined ? defaultStorage() : options.storage,
    namespace: options.namespace ?? 'sigport',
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
      const usable = (state.availability[id] ?? 'ready') === 'ready';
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
      const pairing = screen.name === 'view' ? viewOf(screen.adapter)?.pairing : undefined;
      if (!pairing) return;
      stopPairing();
      const own = new AbortController();
      pairingController = own;
      const signal = own.signal;
      set({ pairing: { uri: null }, error: null });
      try {
        const started = await pairing.start({ ...context(), signal });
        if (signal.aborted) return;
        set({ pairing: { uri: started.uri } });
        const account = await started.account;
        if (!signal.aborted) await adopt(account);
      } catch (reason) {
        // Stopped on purpose (going back, or signing in another way) is not an error.
        if (!signal.aborted) set({ pairing: null, error: describeError(reason, options.messages) });
      }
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
      resetController();
      for (const subscription of subscriptions) subscription.unsubscribe();
      listeners.clear();
    },
  };
  return sigport;
}
