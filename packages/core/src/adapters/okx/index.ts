import { BaseAccount, type SerializedAccount } from 'applesauce-accounts';
import { defineAdapter } from '../../define.js';
import type { PageScope } from '../../types.js';
import { WalletProviderSigner, providerState, restoreCommonFields, type WalletNostrProvider } from '../_shared/wallet.js';
import { OKX_LOGO } from './logo.js';

/** OKX Wallet's provider in a page, when the wallet injected one. */
export function okxProvider(scope: PageScope = globalThis as PageScope): WalletNostrProvider | undefined {
  return (scope.okxwallet as { nostr?: WalletNostrProvider } | undefined)?.nostr;
}

/**
 * An account whose key OKX Wallet holds. It is remembered by type and public key
 * only; on restore it signs through whatever OKX provider the page has.
 */
export class OkxAccount extends BaseAccount<WalletProviderSigner, undefined, unknown> {
  static readonly type = 'okx';

  override toJSON(): SerializedAccount<undefined, unknown> {
    return this.saveCommonFields({ signer: undefined });
  }

  static fromJSON(json: SerializedAccount<undefined, unknown>): OkxAccount {
    return restoreCommonFields(new OkxAccount(json.pubkey, new WalletProviderSigner(() => okxProvider())), json);
  }

  /** Ask OKX Wallet for its identity. */
  static async connect(scope?: PageScope): Promise<OkxAccount> {
    const signer = new WalletProviderSigner(() => okxProvider(scope));
    return new OkxAccount(await signer.getPublicKey(), signer);
  }
}

/** Sign in with OKX Wallet. */
export const okx = (options: { readonly logo?: string } = {}) =>
  defineAdapter({
    id: 'okx',
    kind: 'wallet',
    label: 'OKX Wallet',
    note: 'Key from your wallet',
    logo: options.logo ?? OKX_LOGO,
    links: { info: 'https://web3.okx.com/build/docs/sdks/chains/nostr/provider', download: 'https://web3.okx.com/download' },
    notes: { missing: 'Not installed', outdated: 'Needs an update', unsupported: "Can't sign here" },
    accounts: [OkxAccount],
    detect: ({ scope }) => providerState(okxProvider(scope)),
    connect: ({ scope }) => OkxAccount.connect(scope),
  });
