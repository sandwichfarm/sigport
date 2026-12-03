import type { Adapter } from './types.js';

/**
 * Declare an adapter. It returns what it is given, typed, so an editor
 * checks every field and completes the rest.
 *
 * @example
 * ```ts
 * export const myWallet = () =>
 *   defineAdapter({
 *     id: 'my-wallet',
 *     kind: 'wallet',
 *     label: 'My Wallet',
 *     note: 'Key from your wallet',
 *     detect: ({ scope }) => (scope.myWallet ? 'ready' : 'missing'),
 *     connect: async () => MyWalletAccount.connect(),
 *   });
 * ```
 */
export function defineAdapter<const A extends Adapter>(adapter: A): A {
  return adapter;
}
