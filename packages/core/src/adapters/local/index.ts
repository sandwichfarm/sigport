import type { IAccount } from 'applesauce-accounts';
import { PasswordAccount } from 'applesauce-accounts/accounts';
import { PasswordSigner } from 'applesauce-signers';
import { defineAdapter } from '../../define.js';
import { ICONS } from '../_shared/icons.js';

/** What `local()` is told. */
export interface LocalOptions {
  /** The shortest password accepted. 12 by default. */
  readonly minPassword?: number;
}

/**
 * Make a new key in this browser, encrypted with a password (NIP-49). The
 * key is never written down in the clear; signing in again asks for the password.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [local({ minPassword: 16 })] });
 * ```
 */
export const local = (options: LocalOptions = {}) => {
  const min = options.minPassword ?? 12;
  return defineAdapter({
    id: 'local',
    kind: 'create',
    label: 'Create a local identity',
    note: 'New key, kept in this browser',
    icon: ICONS.plus,
    accountTypes: ['ncryptsec'],
    view: {
      title: 'Create a local identity',
      fields: [
        { name: 'password', label: `Password (at least ${min} characters)`, type: 'password', autocomplete: 'new-password' },
        { name: 'confirm', label: 'Repeat the password', type: 'password', autocomplete: 'new-password' },
      ],
      note: 'The key is generated here and encrypted with this password. Lose the password and the identity is gone; nobody can reset it.',
      actions: [
        {
          id: 'create',
          label: 'Create and sign in',
          primary: true,
          needs: ['password', 'confirm'],
          run: async ({ values }) => {
            const password = values.password ?? '';
            if (password.length < min) throw new Error(`Use at least ${min} characters.`);
            if (password !== values.confirm) throw new Error('invalid:password-mismatch');
            const signer = new PasswordSigner();
            signer.key = crypto.getRandomValues(new Uint8Array(32));
            await signer.setPassword(password);
            return new PasswordAccount(await signer.getPublicKey(), signer);
          },
        },
      ],
    },
    unlock: {
      needs: (account: IAccount) => account instanceof PasswordAccount && !account.unlocked,
      view: (account: IAccount) => ({
        title: `Unlock ${(account.metadata as { name?: string } | undefined)?.name ?? `${account.pubkey.slice(0, 8)}…`}`,
        fields: [{ name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' }],
        actions: [
          {
            id: 'unlock',
            label: 'Unlock',
            primary: true,
            needs: ['password'],
            run: async ({ values }) => {
              await (account as PasswordAccount).unlock(values.password ?? '');
            },
          },
        ],
      }),
    },
  });
};
