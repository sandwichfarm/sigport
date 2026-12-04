import { NostrConnectAccount } from 'applesauce-accounts/accounts';
import { RelayPool } from 'applesauce-relay';
import type { IAccount } from 'applesauce-accounts';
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
  /**
   * NIP-46 permissions to ask the signer for, such as `sign_event:1` or `nip44_encrypt`.
   * Sent with the pairing code and with the `connect` request for a pasted code. None by default.
   */
  readonly permissions?: readonly string[];
  /**
   * Event kinds to ask permission to sign: `[1, 30023]` asks for `get_public_key`, `sign_event:1` and `sign_event:30023`.
   * Added to `permissions`.
   */
  readonly kinds?: readonly number[];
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
  const permissions = requestedPermissions(options);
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
            const signer = await NostrConnectSigner.fromBunkerURI(code, {
              ...(options.pool ? { pool: options.pool } : {}),
              ...(permissions ? { permissions } : {}),
            });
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
          const uri = signer.getNostrConnectURI({
            name: app.name,
            ...(app.url ? { url: app.url } : {}),
            ...(app.image ? { image: app.image } : {}),
            ...(permissions ? { permissions } : {}),
          });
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

/** The permissions `options` asks for, without repeats, or `undefined` when it asks for none. */
function requestedPermissions(options: Pick<RemoteOptions, 'permissions' | 'kinds'>): string[] | undefined {
  const all = [...(options.permissions ?? []), ...(options.kinds?.length ? NostrConnectSigner.buildSigningPermissions([...options.kinds]) : [])];
  return all.length ? [...new Set(all)] : undefined;
}

/** Whether `account` is a remote signer (NIP-46) account, whose signer is a `NostrConnectSigner`. */
export function isRemoteAccount(account: IAccount | null | undefined): account is NostrConnectAccount {
  // By shape, not `instanceof`: an app may load its own copy of applesauce-signers.
  return account?.type === NostrConnectAccount.type && typeof (account.signer as Partial<NostrConnectSigner> | undefined)?.getNbunksec === 'function';
}

/**
 * The session of a remote signer account as an `nbunksec`, for a server to
 * sign with after the browser closes: `NostrConnectSigner.fromNbunksec(nbunksec)`.
 * It holds the client secret key, so treat it like a password.
 *
 * Throws `invalid:not-remote-account` for an account that is not a remote signer.
 *
 * @example
 * ```ts
 * const account = sigport.state.active;
 * if (isRemoteAccount(account)) await fetch('/session', { method: 'POST', body: exportSession(account) });
 * ```
 */
export function exportSession(account: IAccount | null | undefined): string {
  if (!isRemoteAccount(account)) throw new Error('invalid:not-remote-account');
  return account.signer.getNbunksec();
}
