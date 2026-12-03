import { defineAdapter } from '../../define.js';
import type { Availability, PageScope } from '../../types.js';
import { METAMASK_LOGO } from './logo.js';
import { SnapAccount, discoverMetaMask, type Eip1193Provider, type Eip6963Scope } from './signer.js';

export { SnapAccount, SnapSigner, discoverMetaMask, type Eip1193Provider, type Eip6963Scope } from './signer.js';

/** What `metamask()` is told. */
export interface MetaMaskOptions {
  /** The Snap that holds the key, such as `npm:@example/nostr-snap`. Without one, MetaMask is listed as unable to sign. */
  readonly snapId?: string;
  readonly logo?: string;
}

function withinTime<T>(work: Promise<T>, waitMs: number, late: T): Promise<T> {
  return Promise.race([work, new Promise<T>((resolve) => setTimeout(() => resolve(late), waitMs))]);
}

async function metamaskState(scope: PageScope, snapId: string | undefined, waitMs: number): Promise<Availability> {
  const provider: Eip1193Provider | undefined = typeof scope.dispatchEvent === 'function' ? await discoverMetaMask(scope as unknown as Eip6963Scope, waitMs) : undefined;
  if (!provider) return 'missing';
  if (!snapId) return 'unsupported';
  const snaps = provider.request({ method: 'wallet_getSnaps' }).then(
    () => true,
    () => false,
  );
  return (await withinTime(snaps, waitMs, false)) ? 'ready' : 'outdated';
}

/**
 * Sign in with MetaMask, through a Snap that holds a Nostr key.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [metamask({ snapId: 'npm:@example/nostr-snap' })] });
 * ```
 */
export const metamask = (options: MetaMaskOptions = {}) =>
  defineAdapter({
    id: 'metamask',
    kind: 'wallet',
    label: 'MetaMask',
    note: 'Key from your wallet',
    logo: options.logo ?? METAMASK_LOGO,
    links: { info: 'https://docs.metamask.io/snaps/', download: 'https://metamask.io/download/' },
    notes: { missing: 'Not installed', outdated: 'Needs an update', unsupported: 'Not ready yet' },
    accounts: [SnapAccount],
    accountTypes: ['metamask-snap'],
    detect: ({ scope, waitMs }) => metamaskState(scope, options.snapId, waitMs),
    connect: async () => {
      if (!options.snapId) throw new Error('unavailable:snap-unconfigured');
      return SnapAccount.connect(options.snapId);
    },
  });
