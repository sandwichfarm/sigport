import type { IAccount } from 'applesauce-accounts';
import type { Sigport, SigportState } from './sigport.js';
import type { CatalogApp, Emphasis, IconPaths, PlannedOption } from './types.js';

/** The square on the right of a row. */
export type Side =
  /** Opens the adapter's list of apps. */
  | { readonly kind: 'catalog'; readonly label: string }
  /** A link: read about it, or get it. */
  | { readonly kind: 'info' | 'download' | 'open'; readonly href: string; readonly label: string };

/** A row, ready to draw: everything a UI needs and nothing it has to work out. */
export interface Row {
  readonly id: string;
  readonly label: string;
  readonly note: string;
  readonly icon?: IconPaths;
  readonly logo?: string;
  readonly emphasis: Emphasis;
  /** Whether clicking the row does anything. */
  readonly enabled: boolean;
  /** Whether the row opens another view (draw a chevron). */
  readonly opens: boolean;
  /** Dashed outline: a throwaway. */
  readonly dashed: boolean;
  readonly side?: Side;
}

const DEFAULT_NOTES = { missing: 'Not installed', outdated: 'Needs an update', unsupported: "Can't sign here", possible: 'Not connected yet' } as const;

/**
 * Describe one planned option as a row.
 *
 * @param sigport - The session.
 * @param option - A row of `state.plan`.
 * @param state - The current state.
 * @returns The row, or `undefined` for an id with no adapter.
 * @example
 * ```ts
 * const rows = state.plan.shown.map((option) => describeRow(sigport, option, state));
 * ```
 */
export function describeRow(sigport: Sigport, option: PlannedOption, state: SigportState): Row | undefined {
  const adapter = sigport.adapter(option.id);
  if (!adapter) return undefined;
  const hasCatalog = Boolean(adapter.catalog?.length);
  const installed = state.installed[adapter.id]?.map((id) => adapter.catalog?.find((entry) => entry.id === id)?.name).filter(Boolean) ?? [];
  const note = option.usable && option.state === 'possible'
    ? (adapter.notes?.possible ?? DEFAULT_NOTES.possible)
    : option.usable
    ? installed.length && adapter.kind === 'extension'
      ? `${installed.join(', ')} is ready in this browser`
      : adapter.note
    : (adapter.notes?.[option.state ?? 'missing'] ?? DEFAULT_NOTES[option.state ?? 'missing']);
  // A row that cannot sign but has a catalog opens the catalog, so the person can get one.
  const enabled = option.usable || hasCatalog;
  const opens = (option.usable && !adapter.connect && Boolean(adapter.view)) || (!option.usable && hasCatalog);
  let side: Side | undefined;
  if (option.usable && hasCatalog && adapter.connect) side = { kind: 'catalog', label: `${adapter.label}: apps you can use` };
  else if (!option.usable && !hasCatalog && option.link) side = { kind: option.link.kind, href: option.link.href, label: `${option.link.kind === 'download' ? 'Get' : 'About'} ${adapter.label}` };
  else if (option.usable && adapter.links?.info && (adapter.kind === 'wallet' || adapter.kind === 'passkey')) side = { kind: 'info', href: adapter.links.info, label: `About ${adapter.label}` };
  return {
    id: adapter.id,
    label: adapter.label,
    note,
    ...(adapter.icon ? { icon: adapter.icon } : {}),
    ...(adapter.logo ? { logo: adapter.logo } : {}),
    emphasis: option.emphasis,
    enabled,
    opens,
    dashed: adapter.kind === 'look',
    ...(side ? { side } : {}),
  };
}

/**
 * Every row of the list: what shows, and what waits behind "Other sign-in options".
 *
 * @example
 * ```ts
 * const { shown, others } = describeRows(sigport, sigport.getState());
 * ```
 */
export function describeRows(sigport: Sigport, state: SigportState): { readonly shown: readonly Row[]; readonly others: readonly Row[] } {
  const rows = (options: readonly PlannedOption[] = []): Row[] => options.map((option) => describeRow(sigport, option, state)).filter((row): row is Row => Boolean(row));
  return { shown: rows(state.plan?.shown), others: rows(state.plan?.others) };
}

/** A catalog app, ready to draw. */
export interface CatalogRow extends CatalogApp {
  /** Found in this page. */
  readonly installed: boolean;
}

/** An adapter's apps, split at its limit. */
export interface CatalogRows {
  /** The apps to list now: installed ones first. */
  readonly shown: readonly CatalogRow[];
  /** The apps behind `Show more`. Empty when there is no limit, or when expanded. */
  readonly hidden: readonly CatalogRow[];
  /** The adapter's own words for the `Show more` button, if it has any. `{count}` is the number hidden. */
  readonly more?: string;
}

/**
 * An adapter's apps, the installed ones first, split at `options.limit` or the
 * adapter's numeric `catalogLimit`. An installed app is never hidden. (`'auto'`
 * needs a layout to measure, so the UI works it out and passes `limit`.)
 *
 * @example
 * ```ts
 * const { shown, hidden } = describeCatalog(sigport, 'remote', state, { limit: 3 });
 * // shown: Amber, Primal, Aegis. hidden: Clave, Nsec.app, Keycast.
 * ```
 */
export function describeCatalog(sigport: Sigport, adapterId: string, state: SigportState, options: { readonly limit?: number; readonly expanded?: boolean } = {}): CatalogRows {
  const adapter = sigport.adapter(adapterId);
  const installed = new Set(state.installed[adapterId] ?? []);
  const rows = (adapter?.catalog ?? []).map((app) => ({ ...app, installed: installed.has(app.id) }));
  const sorted = [...rows.filter((row) => row.installed), ...rows.filter((row) => !row.installed)];
  const limit = options.limit ?? (typeof adapter?.catalogLimit === 'number' ? adapter.catalogLimit : undefined);
  const cut = options.expanded || limit === undefined ? sorted.length : Math.max(limit, installed.size);
  // Hiding only one app would take as much room as showing it.
  const shownCount = sorted.length - cut <= 1 ? sorted.length : cut;
  return { shown: sorted.slice(0, shownCount), hidden: sorted.slice(shownCount), ...(adapter?.catalogMore ? { more: adapter.catalogMore } : {}) };
}

const TYPE_NAMES: Readonly<Record<string, string>> = {
  extension: 'browser extension',
  'nostr-connect': 'remote signer',
  ncryptsec: 'local identity',
  readonly: 'read-only',
  onekey: 'OneKey',
  okx: 'OKX Wallet',
  'metamask-snap': 'MetaMask',
  passkey: 'passkey',
};

/**
 * How a remembered account is shown: its name or a short key, and how it signs.
 *
 * @example
 * ```ts
 * describeAccount(account); // { name: 'alice', via: 'passkey' }
 * ```
 */
export function describeAccount(account: IAccount): { readonly name: string; readonly via: string } {
  const named = (account.metadata as { name?: string } | undefined)?.name;
  return { name: named ?? `${account.pubkey.slice(0, 8)}…${account.pubkey.slice(-4)}`, via: TYPE_NAMES[account.type] ?? account.type };
}
