import { describe, expect, it } from '@jest/globals';
import { assertIsConfirmationDialog, installSnap } from '@metamask/snaps-jest';
import type { JsonRpcParams } from '@metamask/snaps-sdk';
import { SnapAccount, SnapSigner, type Eip1193Provider } from '@sigport/core/adapters/metamask';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import * as nip04 from 'nostr-tools/nip04';
import * as nip44 from 'nostr-tools/nip44';

const SNAP_ID = 'local:http://localhost:8080';
const TEMPLATE = { kind: 1, created_at: 1_700_000_000, tags: [['t', 'sigport']], content: 'hello from sigport' };

type Snap = Awaited<ReturnType<typeof installSnap>>;

/**
 * MetaMask's EIP-1193 surface, as far as sigport's SnapSigner uses it, with the Snap running in
 * MetaMask's simulator behind it. `decide` answers the signing confirmation.
 */
function metamask(snap: Snap, decide: 'approve' | 'decline' = 'approve'): Eip1193Provider & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async request(args) {
      // The page reaches MetaMask over a JSON channel, so what arrives is the JSON form of the call.
      const { method, params } = JSON.parse(JSON.stringify(args)) as { method: string; params?: unknown };
      calls.push(method);
      if (method === 'wallet_requestSnaps' || method === 'wallet_getSnaps') return {};
      if (method !== 'wallet_invokeSnap') throw new Error(`unexpected ${method}`);
      const { snapId, request } = params as { snapId: string; request: { method: string; params?: JsonRpcParams } };
      expect(snapId).toBe(SNAP_ID);
      const pending = snap.request({ ...request, origin: 'https://app.example' });
      if (request.method === 'signEvent') {
        const ui = await pending.getInterface();
        assertIsConfirmationDialog(ui);
        await (decide === 'approve' ? ui.ok() : ui.cancel());
      }
      const { response } = await pending;
      if ('error' in response) {
        const error = response.error as { message: string; code: number };
        throw Object.assign(new Error(error.message), { code: error.code });
      }
      return response.result;
    },
  };
}

describe('sigport SnapSigner against the Snap', () => {
  it('connects, and signs an event that sigport verifies', async () => {
    const snap = await installSnap();
    const wallet = metamask(snap);
    const account = await SnapAccount.connect(SNAP_ID, async () => wallet);
    expect(account.pubkey).toMatch(/^[0-9a-f]{64}$/);
    expect(wallet.calls).toEqual(['wallet_requestSnaps', 'wallet_invokeSnap']);

    const event = await account.signer.signEvent(TEMPLATE);
    expect(event.pubkey).toBe(account.pubkey);
    expect(event.content).toBe(TEMPLATE.content);
    expect(event.tags).toEqual(TEMPLATE.tags);
    expect(event.id).toMatch(/^[0-9a-f]{64}$/);
    expect(event.sig).toMatch(/^[0-9a-f]{128}$/);
  });

  it('remembers the account by Snap id and signs again after a restore', async () => {
    const snap = await installSnap();
    const wallet = metamask(snap);
    const account = await SnapAccount.connect(SNAP_ID, async () => wallet);
    SnapAccount.locateWallet = async () => wallet;
    const restored = SnapAccount.fromJSON(JSON.parse(JSON.stringify(account.toJSON())));
    expect(restored.pubkey).toBe(account.pubkey);
    expect((await restored.signer.signEvent(TEMPLATE)).pubkey).toBe(account.pubkey);
  });

  it('surfaces a declined confirmation as an error with code 4001', async () => {
    const snap = await installSnap();
    const signer = new SnapSigner(SNAP_ID, async () => metamask(snap, 'decline'));
    await expect(signer.signEvent(TEMPLATE)).rejects.toMatchObject({ code: 4001 });
  });

  it('round-trips nip44 and nip04 with a peer', async () => {
    const snap = await installSnap();
    const signer = new SnapSigner(SNAP_ID, async () => metamask(snap));
    const own = await signer.getPublicKey();
    const peer = generateSecretKey();
    const peerPub = getPublicKey(peer);

    const sealed = await signer.nip44.encrypt(peerPub, 'nip44 secret');
    expect(nip44.decrypt(sealed, nip44.getConversationKey(peer, own))).toBe('nip44 secret');
    const fromPeer = nip44.encrypt('nip44 reply', nip44.getConversationKey(peer, own));
    expect(await signer.nip44.decrypt(peerPub, fromPeer)).toBe('nip44 reply');

    const legacy = await signer.nip04.encrypt(peerPub, 'nip04 secret');
    expect(await nip04.decrypt(peer, own, legacy)).toBe('nip04 secret');
    expect(await signer.nip04.decrypt(peerPub, await nip04.encrypt(peer, own, 'nip04 reply'))).toBe('nip04 reply');
  });
});
