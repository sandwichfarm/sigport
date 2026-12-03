import { isHexKey } from 'applesauce-core/helpers';
import { verifyEvent, type EventTemplate, type NostrEvent } from 'applesauce-core/helpers/event';
import type { ISigner } from 'applesauce-signers';

/**
 * A key a wallet handed back, checked before anything trusts it.
 *
 * @throws `invalid:wallet-key` unless it is 64 hex characters.
 */
export function checkedWalletKey(key: unknown): string {
  if (typeof key !== 'string' || !isHexKey(key)) throw new Error('invalid:wallet-key');
  return key;
}

/**
 * An event a wallet signed, checked before anything publishes it.
 *
 * @throws `invalid:wallet-signature` unless its id and signature verify.
 */
export function checkedWalletEvent(event: unknown): NostrEvent {
  if (!event || typeof event !== 'object') throw new Error('invalid:wallet-signature');
  // A fresh object: applesauce caches a passed check on the event itself, and a wallet's object could carry that mark.
  const { id, pubkey, created_at, kind, tags, content, sig } = event as NostrEvent;
  const fresh: NostrEvent = { id, pubkey, created_at, kind, tags, content, sig };
  if (!verifyEvent(fresh)) throw new Error('invalid:wallet-signature');
  return fresh;
}

/**
 * Copy a remembered account's id and metadata onto a restored one, as
 * applesauce's `loadCommonFields` does.
 */
export function restoreCommonFields<A extends { id: string }>(account: A, json: { readonly id: string; readonly metadata?: unknown }): A {
  account.id = json.id;
  if (json.metadata) (account as { metadata?: unknown }).metadata = json.metadata;
  return account;
}

/** The browser-extension signing surface (NIP-07), as wallets inject it under their own names. */
export type WalletNostrProvider = ISigner;

/**
 * A signer that forwards to a wallet's injected provider. The provider is
 * looked up on every call, so an account restored before the wallet finished
 * injecting still finds it.
 *
 * @example
 * ```ts
 * const signer = new WalletProviderSigner(() => window.$onekey?.nostr);
 * ```
 */
export class WalletProviderSigner implements ISigner {
  private pubkey: string | undefined;
  declare readonly nip04?: NonNullable<ISigner['nip04']>;
  declare readonly nip44?: NonNullable<ISigner['nip44']>;

  /** @param locate - Returns the wallet's provider, or nothing when the wallet is not in the page. */
  constructor(private readonly locate: () => WalletNostrProvider | undefined) {
    // Which ciphers exist is read once, as wallets inject before the page runs; each call still finds the provider anew.
    const found = locate();
    if (found?.nip04) (this as { nip04?: unknown }).nip04 = this.cipher('nip04');
    if (found?.nip44) (this as { nip44?: unknown }).nip44 = this.cipher('nip44');
  }

  private cipher(name: 'nip04' | 'nip44'): NonNullable<ISigner['nip44']> {
    const live = (): NonNullable<ISigner['nip44']> => {
      const cipher = this.provider()[name];
      if (!cipher) throw new Error('unavailable:wallet-cannot-encrypt');
      return cipher;
    };
    return { encrypt: async (pubkey, plaintext) => live().encrypt(pubkey, plaintext), decrypt: async (pubkey, ciphertext) => live().decrypt(pubkey, ciphertext) };
  }

  private provider(): WalletNostrProvider {
    const provider = this.locate();
    if (!provider) throw new Error('unavailable:wallet-missing');
    return provider;
  }

  /** The wallet's public key, asked once and remembered. */
  async getPublicKey(): Promise<string> {
    this.pubkey ??= checkedWalletKey(await this.provider().getPublicKey());
    return this.pubkey;
  }

  /** Have the wallet sign an event, and check what comes back. */
  async signEvent(template: EventTemplate): Promise<NostrEvent> {
    return checkedWalletEvent(await this.provider().signEvent(template));
  }
}

/** The state of a wallet's provider: missing, unable to sign, or ready. */
export function providerState(provider: { signEvent?: unknown } | undefined): 'ready' | 'missing' | 'unsupported' {
  if (!provider) return 'missing';
  return typeof provider.signEvent === 'function' ? 'ready' : 'unsupported';
}
