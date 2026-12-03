import { AccountManager, type IAccount, type IAccountConstructor, type SerializedAccount } from 'applesauce-accounts';
import { registerCommonAccountTypes } from 'applesauce-accounts/accounts';
import type { ISigner } from 'applesauce-signers';
import type { AccountType } from './types.js';

/** The part of `localStorage` sigport uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Account types whose saved form holds a raw secret: `nsec` writes the key,
 * `seed-words` the mnemonic. They are never added or restored. A local key is
 * kept as a `PasswordAccount`, whose `ncryptsec` is encrypted (NIP-49).
 */
export const PLAINTEXT_KEY_ACCOUNT_TYPES: readonly string[] = Object.freeze(['nsec', 'seed-words']);

/** An `AccountManager` that refuses accounts whose saved form would hold a plaintext key. */
export class SafeAccountManager extends AccountManager {
  /**
   * Add an account, refusing plaintext-key types.
   *
   * @throws `denied:plaintext-key-persistence` for `nsec` and `seed-words` accounts.
   */
  override addAccount(account: IAccount): void {
    if (PLAINTEXT_KEY_ACCOUNT_TYPES.includes(account.type)) throw new Error('denied:plaintext-key-persistence');
    super.addAccount(account);
  }
}

/** What {@link createAccounts} is told. */
export interface AccountsOptions {
  /** Where accounts are kept. `localStorage` in a browser; nothing kept without one. */
  readonly storage?: StorageLike | null;
  /** Key prefix, so `sigport` keeps `sigport:accounts:v1`. */
  readonly namespace: string;
  /** Extra account types to restore, from the adapters. */
  readonly types: readonly AccountType[];
}

function readJson<T>(storage: StorageLike, key: string, fallback: T): T {
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * An account manager with applesauce's common types and the adapters' own
 * registered, restored from storage, and saved on every change. Accounts that
 * refuse to be written down (a throwaway key) are skipped when saving.
 *
 * @param options - Storage, key prefix and extra types.
 * @returns The manager.
 * @example
 * ```ts
 * const accounts = createAccounts({ storage: localStorage, namespace: 'sigport', types: [] });
 * ```
 */
export function createAccounts(options: AccountsOptions): AccountManager {
  const manager = new SafeAccountManager();
  registerCommonAccountTypes(manager);
  for (const type of options.types) manager.types.set(type.type, type as unknown as IAccountConstructor<ISigner>);

  const storage = options.storage;
  if (!storage) return manager;
  const accountsKey = `${options.namespace}:accounts:v1`;
  const activeKey = `${options.namespace}:active-account:v1`;

  const saved = readJson<SerializedAccount[]>(storage, accountsKey, []).filter((entry) => !PLAINTEXT_KEY_ACCOUNT_TYPES.includes(entry.type));
  manager.fromJSON(saved, true);
  const activeId = readJson<string | null>(storage, activeKey, null);
  if (activeId && manager.getAccount(activeId)) manager.setActive(activeId);

  manager.accounts$.subscribe(() => storage.setItem(accountsKey, JSON.stringify(manager.toJSON(true))));
  manager.active$.subscribe((account) => {
    if (account) storage.setItem(activeKey, JSON.stringify(account.id));
    else storage.removeItem(activeKey);
  });
  return manager;
}
