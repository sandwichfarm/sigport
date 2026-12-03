import type { IAccount } from 'applesauce-accounts';
import { defineAdapter } from '../../define.js';
import type { PageScope } from '../../types.js';
import { ICONS } from '../_shared/icons.js';
import { PasskeyAccount, configurePasskeys, createPasskeyAccount, usePasskeyAccount, type PasskeyDerivation } from './signer.js';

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
  const { defaultName, ...derivation } = options;
  return defineAdapter({
    id: 'passkey',
    kind: 'passkey',
    label: 'Passkey',
    note: "Use your device's screen lock",
    icon: ICONS.passkey,
    links: { info: 'https://passkeys.dev/' },
    notes: { unsupported: 'Not supported here' },
    accounts: [PasskeyAccount],
    accountTypes: ['passkey'],
    setup: ({ app }) => configurePasskeys({ rpName: app.name, ...derivation }),
    detect: ({ scope, waitMs }) => passkeyState(scope, waitMs),
    view: (app) => ({
      title: 'Passkey',
      lede: 'Your device keeps the passkey and unlocks it with your fingerprint, face, or PIN.',
      fields: [{ name: 'name', label: 'Name for a new passkey', value: defaultName ?? app.name, autocomplete: 'off' }],
      actions: [
        { id: 'use', label: 'Use my passkey', primary: true, fields: [], run: () => usePasskeyAccount() },
        { id: 'create', label: 'Make a new passkey', fields: ['name'], run: ({ values }) => createPasskeyAccount((values.name ?? '').trim() || defaultName || app.name) },
      ],
    }),
    unlock: {
      needs: (account: IAccount) => account instanceof PasskeyAccount && !account.unlocked,
      run: (account: IAccount) => (account as PasskeyAccount).unlock(),
    },
  });
};
