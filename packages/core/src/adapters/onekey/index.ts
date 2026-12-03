import { BaseAccount, type SerializedAccount } from 'applesauce-accounts';
import { defineAdapter } from '../../define.js';
import type { PageScope } from '../../types.js';
import { WalletProviderSigner, providerState, restoreCommonFields, type WalletNostrProvider } from '../_shared/wallet.js';
import { ONEKEY_LOGO } from './logo.js';

/** OneKey's provider in a page, when the wallet injected one. */
export function oneKeyProvider(scope: PageScope = globalThis as PageScope): WalletNostrProvider | undefined {
  return (scope.$onekey as { nostr?: WalletNostrProvider } | undefined)?.nostr;
}

/**
 * An account whose key OneKey holds. It is remembered by type and public key
 * only; on restore it signs through whatever OneKey provider the page has.
 */
export class OneKeyAccount extends BaseAccount<WalletProviderSigner, undefined, unknown> {
  static readonly type = 'onekey';

  override toJSON(): SerializedAccount<undefined, unknown> {
    return this.saveCommonFields({ signer: undefined });
  }

  static fromJSON(json: SerializedAccount<undefined, unknown>): OneKeyAccount {
    return restoreCommonFields(new OneKeyAccount(json.pubkey, new WalletProviderSigner(() => oneKeyProvider())), json);
  }

  /** Ask OneKey for its identity. */
  static async connect(scope?: PageScope): Promise<OneKeyAccount> {
    const signer = new WalletProviderSigner(() => oneKeyProvider(scope));
    return new OneKeyAccount(await signer.getPublicKey(), signer);
  }
}

/** Sign in with the OneKey wallet. */
export const onekey = (options: { readonly logo?: string } = {}) =>
  defineAdapter({
    id: 'onekey',
    kind: 'wallet',
    label: 'OneKey',
    note: 'Key from your wallet',
    logo: options.logo ?? ONEKEY_LOGO,
    links: { info: 'https://onekey.so/download/', download: 'https://onekey.so/download/' },
    notes: { missing: 'Not installed', outdated: 'Needs an update', unsupported: "Can't sign here" },
    accounts: [OneKeyAccount],
    detect: ({ scope }) => providerState(oneKeyProvider(scope)),
    connect: ({ scope }) => OneKeyAccount.connect(scope),
  });
