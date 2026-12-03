import { BaseAccount, type SerializedAccount } from 'applesauce-accounts';
import { getPublicKey } from 'applesauce-core/helpers/keys';
import { PrivateKeySigner } from 'applesauce-signers';
import { defineAdapter } from '../../define.js';
import { ICONS } from '../_shared/icons.js';

/** The type of an account that is never written down. */
export const THROWAWAY_ACCOUNT_TYPE = 'throwaway';

/**
 * A fresh key held in memory and nowhere else. It signs like any other, and
 * refuses to be saved, so a reload starts without it.
 */
export class ThrowawayAccount extends BaseAccount<PrivateKeySigner, never, { name: string }> {
  static readonly type = THROWAWAY_ACCOUNT_TYPE;

  /** @throws `denied:plaintext-key-persistence`, always. */
  override toJSON(): SerializedAccount<never, { name: string }> {
    throw new Error('denied:plaintext-key-persistence');
  }
}

/** Make an account that lasts until the page goes away. */
export function createThrowawayAccount(name = 'Just looking'): ThrowawayAccount {
  const signer = new PrivateKeySigner();
  const account = new ThrowawayAccount(getPublicKey(signer.key), signer);
  account.metadata = { name };
  return account;
}

/** What `guest()` is told. */
export interface GuestOptions {
  readonly label?: string;
  readonly note?: string;
  /** What the throwaway account is called. */
  readonly name?: string;
}

/**
 * Try things with a throwaway key, gone when the tab closes.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [guest({ label: 'Try the demo' })] });
 * ```
 */
export const guest = (options: GuestOptions = {}) =>
  defineAdapter({
    id: 'guest',
    kind: 'look',
    label: options.label ?? 'Just look around',
    note: options.note ?? 'Throwaway, gone when this tab closes',
    icon: ICONS.compass,
    accountTypes: [THROWAWAY_ACCOUNT_TYPE],
    connect: async () => createThrowawayAccount(options.name),
  });
