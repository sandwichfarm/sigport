import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEVER } from 'rxjs';
import { bytesToHex } from '@noble/hashes/utils.js';
import { NostrConnectAccount, ReadonlyAccount } from 'applesauce-accounts/accounts';
import { NostrConnectSigner, PrivateKeySigner } from 'applesauce-signers';
import { exportSession, isRemoteAccount, remote, type RemoteOptions } from '../src/adapters/remote/index.js';
import type { AppInfo, View } from '../src/types.js';

const app: AppInfo = { name: 'Test app' };
const REMOTE = 'a'.repeat(64);

/** A pool that never answers: enough for a signer to make its pairing code. */
const pool = { subscription: () => NEVER, publish: async () => [] } as unknown as RemoteOptions['pool'];

function viewOf(options: RemoteOptions): View {
  const adapter = remote({ pool, ...options });
  return (adapter.view as (app: AppInfo) => View)(app);
}

async function pairingURI(options: RemoteOptions): Promise<URL> {
  const controller = new AbortController();
  const { uri } = await viewOf(options).pairing!.start({ signal: controller.signal, relay: 'wss://relay.example' } as never);
  controller.abort();
  return new URL(uri);
}

/** Paste a bunker code and return the options `fromBunkerURI` was given. */
async function pasted(options: RemoteOptions) {
  const signer = new NostrConnectSigner({ relays: ['wss://relay.example'], remote: REMOTE, pool });
  vi.spyOn(signer, 'getPublicKey').mockResolvedValue(REMOTE);
  const fromBunkerURI = vi.spyOn(NostrConnectSigner, 'fromBunkerURI').mockResolvedValue(signer);
  const connect = viewOf(options).actions!.find((action) => action.id === 'connect')!;
  await connect.run({ values: { code: `bunker://${REMOTE}?relay=wss://relay.example` } } as never);
  return fromBunkerURI.mock.calls[0]![1];
}

afterEach(() => vi.restoreAllMocks());

describe('remote permissions', () => {
  it('asks for none by default', async () => {
    expect((await pairingURI({})).searchParams.has('perms')).toBe(false);
    expect(await pasted({})).not.toHaveProperty('permissions');
  });

  it('puts permissions and kinds in the pairing code, without repeats', async () => {
    const uri = await pairingURI({ permissions: ['nip44_encrypt', 'sign_event:1'], kinds: [1, 30023] });
    expect(uri.searchParams.get('perms')?.split(',')).toEqual(['nip44_encrypt', 'sign_event:1', 'get_public_key', 'sign_event:30023']);
  });

  it('sends them with the connect request for a pasted code', async () => {
    expect((await pasted({ kinds: [1] }))?.permissions).toEqual(['get_public_key', 'sign_event:1']);
  });
});

describe('exportSession', () => {
  it('gives the nbunksec of a remote signer account, which rebuilds the same session', async () => {
    // As after a pairing code: no bunker secret.
    const signer = new NostrConnectSigner({ relays: ['wss://relay.example'], remote: REMOTE, pool });
    const account = new NostrConnectAccount(REMOTE, signer);
    expect(isRemoteAccount(account)).toBe(true);

    const nbunksec = exportSession(account);
    expect(nbunksec.startsWith('nbunksec1')).toBe(true);
    const clientKey = bytesToHex(signer.signer.key);
    expect(NostrConnectSigner.parseNbunksec(nbunksec)).toMatchObject({ remote: REMOTE, clientKey, relays: ['wss://relay.example'] });

    // What a server does with it.
    const rebuilt = await NostrConnectSigner.fromNbunksec(nbunksec, { pool });
    expect(rebuilt.remote).toBe(REMOTE);
    expect(rebuilt.relays).toEqual(['wss://relay.example']);
    expect(bytesToHex(rebuilt.signer.key)).toBe(clientKey);
    await rebuilt.close();
  });

  it('keeps the bunker secret of a pasted code', () => {
    const signer = new NostrConnectSigner({ relays: ['wss://relay.example'], remote: REMOTE, bunkerSecret: 'shh', pool });
    expect(NostrConnectSigner.parseNbunksec(exportSession(new NostrConnectAccount(REMOTE, signer)))).toMatchObject({ bunkerSecret: 'shh' });
  });

  it('refuses any other account', () => {
    const other = new ReadonlyAccount(REMOTE, new PrivateKeySigner() as never);
    expect(isRemoteAccount(other)).toBe(false);
    expect(isRemoteAccount(null)).toBe(false);
    expect(() => exportSession(other)).toThrow('invalid:not-remote-account');
  });
});
