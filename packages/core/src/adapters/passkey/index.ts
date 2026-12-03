import type { IAccount } from 'applesauce-accounts';
import { defineAdapter } from '../../define.js';
import type { PageScope } from '../../types.js';
import { ICONS } from '../_shared/icons.js';
import { DEFAULT_DERIVATION, PasskeyAccount, createPasskeyAccount, usePasskeyAccount, type PasskeyCredentials, type PasskeyDerivation } from './signer.js';

export * from './signer.js';

/** `PublicKeyCredential` as far as detection reads it. */
interface PasskeySupport {
  getClientCapabilities?(): Promise<Record<string, boolean>>;
}

function withinTime<T>(work: Promise<T>, waitMs: number, late: T): Promise<T> {
  return Promise.race([work, new Promise<T>((resolve) => setTimeout(() => resolve(late), waitMs))]);
}

/** Whether this browser can give a passkey's secret (WebAuthn PRF). Never prompts. */
export async function passkeyState(scope: PageScope, waitMs = 300): Promise<'ready' | 'unsupported'> {
  const support = scope.PublicKeyCredential as PasskeySupport | undefined;
  if (!support) return 'unsupported';
  // A browser that cannot say what it supports is given the chance; making the passkey says no if it must.
  if (!support.getClientCapabilities) return 'ready';
  const unknown: Record<string, boolean> = {};
  const capabilities = await withinTime(support.getClientCapabilities().catch(() => unknown), waitMs, unknown);
  return capabilities['extension:prf'] === false ? 'unsupported' : 'ready';
}

/** What `passkey()` is told. */
export interface PasskeyOptions extends Partial<PasskeyDerivation> {
  /** The default name for a new passkey in the person's password manager. The app name by default. */
  readonly defaultName?: string;
  /** Where passkeys are asked for. `navigator.credentials` by default; tests pass a fake. */
  readonly credentials?: () => PasskeyCredentials;
}

/**
 * Sign in with a passkey: the device's screen lock gives back the key each
 * time, and nothing writes it down.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [passkey({ rpName: 'My app' })] });
 * ```
 */
export const passkey = (options: PasskeyOptions = {}) => {
  const { defaultName, credentials: credentialsOf, ...chosen } = options;
  const derivation: PasskeyDerivation = { salt: chosen.salt ?? DEFAULT_DERIVATION.salt, info: chosen.info ?? DEFAULT_DERIVATION.info, rpName: chosen.rpName ?? '' };
  const credentials = (): PasskeyCredentials => credentialsOf?.() ?? globalThis.navigator.credentials;
  // Remembered accounts restore through this class, so they keep this adapter's derivation and nobody else's.
  const Account: typeof PasskeyAccount = class extends PasskeyAccount {
    static override derivation = derivation;
  };
  return defineAdapter({
    id: 'passkey',
    kind: 'passkey',
    label: 'Passkey',
    note: "Use your device's screen lock",
    icon: ICONS.passkey,
    links: { info: 'https://passkeys.dev/' },
    notes: { unsupported: 'Not supported here' },
    accounts: [Account],
    accountTypes: ['passkey'],
    detect: ({ scope, waitMs }) => passkeyState(scope, waitMs),
    view: (app) => ({
      title: 'Passkey',
      lede: 'Your device keeps the passkey and unlocks it with your fingerprint, face, or PIN.',
      fields: [{ name: 'name', label: 'Name for a new passkey', value: defaultName ?? app.name, autocomplete: 'off' }],
      actions: [
        { id: 'use', label: 'Use my passkey', primary: true, fields: [], run: () => usePasskeyAccount(credentials(), derivation) },
        {
          id: 'create',
          label: 'Make a new passkey',
          fields: ['name'],
          run: ({ values }) => createPasskeyAccount((values.name ?? '').trim() || defaultName || app.name, credentials(), { ...derivation, rpName: derivation.rpName || app.name }),
        },
      ],
    }),
    unlock: {
      needs: (account: IAccount) => account instanceof PasskeyAccount && !account.unlocked,
      run: (account: IAccount) => (account as PasskeyAccount).unlock(credentials()),
    },
  });
};
