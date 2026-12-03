import { ExtensionAccount } from 'applesauce-accounts/accounts';
import { defineAdapter } from '../../define.js';
import type { CatalogApp, PageScope } from '../../types.js';
import { ICONS } from '../_shared/icons.js';
import { EXTENSIONS } from './catalog.js';

export { EXTENSIONS } from './catalog.js';

/** What `extension()` is told. */
export interface ExtensionOptions {
  /** The extensions listed in its drill-in view. */
  readonly catalog?: readonly CatalogApp[];
  readonly label?: string;
  readonly note?: string;
}

/**
 * Whether a page has a signing extension (NIP-07) that is not a wallet
 * wearing its other hat: OneKey and OKX also put their provider at
 * `window.nostr`, and that alone does not count.
 */
export function hasSigningExtension(scope: PageScope): boolean {
  const nostr = scope.nostr;
  if (!nostr) return false;
  const onekey = (scope.$onekey as { nostr?: unknown } | undefined)?.nostr;
  const okx = (scope.okxwallet as { nostr?: unknown } | undefined)?.nostr;
  return nostr !== onekey && nostr !== okx;
}

/**
 * Sign in with a browser extension (NIP-07), such as Alby or nos2x.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [extension()] });
 * ```
 */
export const extension = (options: ExtensionOptions = {}) =>
  defineAdapter({
    id: 'extension',
    kind: 'extension',
    label: options.label ?? 'Browser extension',
    note: options.note ?? 'Signer in this browser',
    icon: ICONS.key,
    links: { info: 'https://github.com/nostr-protocol/nips/blob/master/07.md' },
    notes: { missing: 'None found', unsupported: 'None found' },
    catalog: options.catalog ?? EXTENSIONS,
    accountTypes: ['extension'],
    detect: ({ scope }) => (hasSigningExtension(scope) ? 'ready' : 'missing'),
    connect: async () => ExtensionAccount.fromExtension(),
  });
