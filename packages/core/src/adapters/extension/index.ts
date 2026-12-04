import { ExtensionAccount } from 'applesauce-accounts/accounts';
import { defineAdapter } from '../../define.js';
import { extensions } from '@sigport/apps';
import type { PageScope } from '../../types.js';
import { catalogFrom, type AppsOptions } from '../_shared/apps.js';
import { ICONS } from '../_shared/icons.js';

/** What `extension()` is told. `apps` are the extensions in its drill-in view: `extensions` from `@sigport/apps` by default. */
export interface ExtensionOptions extends AppsOptions {
  readonly label?: string;
  readonly note?: string;
}

/**
 * Whether a page has a signing extension (NIP-07) that is not a wallet
 * wearing its other hat: OneKey and OKX Wallet also put a provider at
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
    ...catalogFrom(options, extensions),
    accountTypes: ['extension'],
    detect: ({ scope }) => (hasSigningExtension(scope) ? 'ready' : 'missing'),
    connect: async () => ExtensionAccount.fromExtension(),
  });
