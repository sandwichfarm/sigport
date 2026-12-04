import type { AdapterKind, Detected, Emphasis, Plan, PlannedOption } from './types.js';

/**
 * Where a row that cannot be used links: to its download when it is missing
 * or too old, to an explanation when it cannot sign this way at all.
 */
function linkFor(entry: Detected): PlannedOption['link'] {
  const { info, download } = entry.links ?? {};
  if (entry.availability === 'unsupported') return info ? { kind: 'info', href: info } : download ? { kind: 'download', href: download } : undefined;
  if (download) return { kind: 'download', href: download };
  return info ? { kind: 'info', href: info } : undefined;
}

function disabled(entry: Detected): PlannedOption {
  const state = entry.availability === 'ready' ? undefined : entry.availability;
  const link = linkFor(entry);
  return { id: entry.id, kind: entry.kind, emphasis: 'quiet', usable: false, ...(state ? { state } : {}), ...(link ? { link } : {}) };
}

/**
 * Lay out the usable rows in `order` of kinds, each kind's adapters in the
 * order they were given. The first row is `top`; rows whose kind is in
 * `likely` are `likely` up to the last such row; the rest are `quiet`.
 */
function ranked(usable: readonly Detected[], order: readonly AdapterKind[], likely: ReadonlySet<AdapterKind>): PlannedOption[] {
  const rows = order.flatMap((kind) => usable.filter((entry) => entry.kind === kind));
  let cut = -1;
  rows.forEach((entry, index) => {
    if (likely.has(entry.kind)) cut = index;
  });
  return rows.map((entry, index) => {
    const emphasis: Emphasis = index === 0 ? 'top' : index <= cut ? 'likely' : 'quiet';
    return { id: entry.id, kind: entry.kind, emphasis, usable: true };
  });
}

const WITH_EXTENSION: readonly AdapterKind[] = ['extension', 'remote', 'wallet', 'passkey', 'create', 'readonly', 'look'];
const WITH_WALLET: readonly AdapterKind[] = ['wallet', 'passkey', 'look', 'create', 'remote', 'readonly'];
const NEWCOMER: readonly AdapterKind[] = ['passkey', 'look', 'create', 'remote', 'readonly'];

/**
 * Order the ways to sign in by what the page offers, the way kernl does.
 *
 * - A signing extension means the person has an identity already, so it and
 *   the remote signer lead, then the wallets.
 * - A wallet without an extension puts the wallets first.
 * - Nothing at all puts a passkey first, then looking around.
 *
 * An extension adapter stays in the list, disabled when absent. Anything else
 * that cannot be used moves to `others`, linked to its download page or an
 * explanation.
 *
 * @param detected - Each adapter's id, kind and availability, in the order the adapters were given.
 * @returns The list and the rows behind "Other sign-in options".
 * @example
 * ```ts
 * const plan = planSignIn([
 *   { id: 'extension', kind: 'extension', availability: 'ready' },
 *   { id: 'remote', kind: 'remote', availability: 'ready' },
 * ]);
 * plan.shown[0]; // { id: 'extension', kind: 'extension', emphasis: 'top', usable: true }
 * ```
 */
export function planSignIn(detected: readonly Detected[]): Plan {
  const usable = detected.filter((entry) => entry.availability === 'ready');
  const pinned = detected.filter((entry) => entry.kind === 'extension' && entry.availability !== 'ready' && entry.availability !== 'possible').map(disabled);
  const possible = detected.filter((entry) => entry.availability === 'possible').map((entry): PlannedOption => ({ id: entry.id, kind: entry.kind, emphasis: 'quiet', usable: true, state: 'possible' }));
  const others = [...possible, ...detected.filter((entry) => entry.kind !== 'extension' && entry.availability !== 'ready' && entry.availability !== 'possible').map(disabled)];
  const has = (kind: AdapterKind): boolean => usable.some((entry) => entry.kind === kind);

  if (has('extension')) return { shown: [...ranked(usable, WITH_EXTENSION, new Set(['extension', 'remote', 'wallet'])), ...pinned], others };
  if (has('wallet')) return { shown: [...ranked(usable, WITH_WALLET, new Set(['wallet', 'passkey', 'look'])), ...pinned], others };
  return { shown: [...ranked(usable, NEWCOMER, new Set(['passkey', 'look', 'create'])), ...pinned], others };
}
