import { NostrConnectAccount } from 'applesauce-accounts/accounts';
import { RelayPool } from 'applesauce-relay';
import { NostrConnectSigner } from 'applesauce-signers';
import { defineAdapter } from '../../define.js';
import { signers } from '@sigport/apps';
import { catalogFrom, type AppsOptions } from '../_shared/apps.js';
import { ICONS } from '../_shared/icons.js';

/** The relays a pairing code asks the signer to answer on, unless told otherwise. */
export const DEFAULT_PAIRING_RELAYS: readonly string[] = ['wss://relay.nsec.app', 'wss://relay.damus.io', 'wss://nos.lol'];

/**
 * Resolves when `url` has been disconnected for `afterMs` in a row, so a brief
 * reconnect does not replace a code someone is scanning. Never resolves if the
 * pool cannot say.
 */
function relayLost(pool: unknown, url: string, afterMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const relay = (pool as { relay?: (url: string) => { connected$?: { subscribe(next: (up: boolean) => void): { unsubscribe(): void } } } } | undefined)?.relay?.(url);
    if (!relay?.connected$) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seenUp = false;
    const subscription = relay.connected$.subscribe((up) => {
      if (up) {
        seenUp = true;
        clearTimeout(timer);
        timer = undefined;
      } else if (seenUp && !timer) {
        timer = setTimeout(() => {
          subscription.unsubscribe();
          resolve();
        }, afterMs);
      }
    });
    signal.addEventListener('abort', () => (clearTimeout(timer), subscription.unsubscribe()), { once: true });
  });
}

/** What `remote()` is told. `apps` are the signer apps in its view: `signers` from `@sigport/apps` by default. */
export interface RemoteOptions extends AppsOptions {
  /** Relays for the pairing code, tried in order: the first that answers is used, and the next one if it drops. */
  readonly relays?: readonly string[];
  /** How long the relay may be unreachable while waiting before the code moves to the next relay, in ms. 5000 by default. */
  readonly dropAfterMs?: number;
  /** The relay pool signers talk through. A new `RelayPool` by default. Kernl passes its own. */
  readonly pool?: ConstructorParameters<typeof NostrConnectSigner>[0]['pool'];
  /** Show the pairing code as soon as the view opens. `false` waits for a click on `Show a pairing code`. Default `true`. */
  readonly autoPairing?: boolean;
  /** The scheme a pasted code must start with. */
  readonly scheme?: string;
  readonly label?: string;
  readonly note?: string;
}

/**
 * Sign in with a signer on another device (NIP-46): show a pairing code for
 * the signer to scan, or paste the code the signer gives.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [remote({ relays: ['wss://relay.nsec.app'] })] });
 * ```
 */
export const remote = (options: RemoteOptions = {}) => {
  const scheme = options.scheme ?? 'bunker';
  return defineAdapter({
    id: 'remote',
    kind: 'remote',
    label: options.label ?? 'Remote signer',
    note: options.note ?? 'Key stays on another device',
    icon: ICONS.phone,
    links: { info: 'https://github.com/nostr-protocol/nips/blob/master/46.md' },
    ...catalogFrom(options, signers),
    accounts: [NostrConnectAccount],
    accountTypes: ['nostr-connect'],
    setup() {
      // Restored remote accounts reach their signer through the shared pool, so it is set before any is restored.
      NostrConnectSigner.pool ??= options.pool ?? new RelayPool();
    },
    view: (app) => ({
      title: 'Remote signer',
      lede: 'Your key stays in an app on another device. Pair once; it approves each signature.',
      fields: [{ name: 'code', label: 'Pairing code from your signer app', placeholder: `${scheme}://…`, mono: true, autocomplete: 'off' }],
      actions: [
        {
          id: 'connect',
          label: 'Connect',
          primary: true,
          needs: ['code'],
          fields: ['code'],
          run: async ({ values }) => {
            const code = (values.code ?? '').trim();
            if (!code.startsWith(`${scheme}://`)) throw new Error('invalid:pairing-code');
            const signer = await NostrConnectSigner.fromBunkerURI(code, options.pool ? { pool: options.pool } : {});
            return new NostrConnectAccount(await signer.getPublicKey(), signer);
          },
        },
      ],
      pairing: {
        label: 'Show a pairing code',
        auto: options.autoPairing ?? true,
        relays: options.relays ?? DEFAULT_PAIRING_RELAYS,
        start: async ({ signal, relay }) => {
          // sigport checked the relays and passes the one that answered.
          const relays = relay ? [relay] : [...(options.relays ?? DEFAULT_PAIRING_RELAYS)];
          const signer = new NostrConnectSigner({ relays, ...(options.pool ? { pool: options.pool } : {}) });
          const uri = signer.getNostrConnectURI({ name: app.name, ...(app.url ? { url: app.url } : {}), ...(app.image ? { image: app.image } : {}) });
          // Stopped before a signer answered: close the relay subscription it was listening on.
          signal.addEventListener('abort', () => void (signer.isConnected ? undefined : signer.close().catch(() => undefined)), { once: true });
          const account = (async () => {
            await signer.waitForSigner(signal);
            return new NostrConnectAccount(await signer.getPublicKey(), signer);
          })();
          // Going back aborts the wait; nobody needs to hear about it.
          account.catch(() => undefined);
          return { uri, account, ...(relay ? { lost: relayLost(options.pool ?? NostrConnectSigner.pool, relay, options.dropAfterMs ?? 5000, signal) } : {}) };
        },
      },
    }),
  });
};
