import { PrivateKeySigner } from 'applesauce-signers';
import { describe, expect, it } from 'vitest';
import { checkedWalletEvent, WalletProviderSigner, type WalletNostrProvider } from '../src/adapters/_shared/wallet.js';
import { discoverMetaMask, SnapSigner, type Eip6963Scope } from '../src/adapters/metamask/signer.js';
import { OneKeyAccount } from '../src/adapters/onekey/index.js';

function announcing(...details: unknown[]): Eip6963Scope {
  const target = new EventTarget();
  target.addEventListener('eip6963:requestProvider', () => {
    for (const detail of details) target.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
  });
  return target;
}

describe('wallet signers at their edges (kernl parity)', () => {
  it('refuses anything that is not an event', () => {
    expect(() => checkedWalletEvent(null)).toThrow('invalid:wallet-signature');
    expect(() => checkedWalletEvent('signed')).toThrow('invalid:wallet-signature');
  });

  it('refuses a forged signature', async () => {
    const key = new PrivateKeySigner();
    const event = await key.signEvent({ kind: 1, content: 'hi', tags: [], created_at: 1 });
    expect(() => checkedWalletEvent({ ...event, content: 'changed' })).toThrow('invalid:wallet-signature');
    expect(checkedWalletEvent(event).id).toBe(event.id);
  });

  it('refuses a malformed key', async () => {
    const signer = new WalletProviderSigner(() => ({ getPublicKey: async () => 'nope', signEvent: async () => ({}) }) as unknown as WalletNostrProvider);
    await expect(signer.getPublicKey()).rejects.toThrow('invalid:wallet-key');
  });

  it('encrypts through the wallet while it can, and says so when it stopped', async () => {
    const key = new PrivateKeySigner();
    const peer = await new PrivateKeySigner().getPublicKey();
    let provider: Partial<WalletNostrProvider> | undefined = { getPublicKey: () => key.getPublicKey(), signEvent: (t) => key.signEvent(t), nip04: key.nip04 };
    const signer = new WalletProviderSigner(() => provider as WalletNostrProvider | undefined);
    expect(await signer.nip04!.decrypt(peer, await signer.nip04!.encrypt(peer, 'hi'))).toBe('hi');
    provider = { getPublicKey: () => key.getPublicKey() };
    await expect(signer.nip04!.encrypt(peer, 'hi')).rejects.toThrow('unavailable:wallet-cannot-encrypt');
    provider = undefined;
    await expect(signer.nip04!.decrypt(peer, 'x')).rejects.toThrow('unavailable:wallet-missing');
  });

  it('restores a remembered wallet account with its name', () => {
    const json = { id: 'a', type: 'onekey', pubkey: 'ab'.repeat(32), signer: undefined, metadata: { name: 'alice' } };
    expect(OneKeyAccount.fromJSON(json).metadata).toEqual({ name: 'alice' });
  });

  it('finds MetaMask among announcing wallets, ignoring the rest', async () => {
    const metamask = { request: async () => null };
    expect(await discoverMetaMask(announcing({ info: { rdns: 'io.rabby' }, provider: { request: async () => null } }, { info: { rdns: 'io.metamask' }, provider: metamask }), 50)).toBe(metamask);
    expect(await discoverMetaMask(announcing({ info: { rdns: 'io.rabby' }, provider: { request: async () => null } }, undefined), 10)).toBeUndefined();
  });

  it('asks a Snap with JSON only: no params key when a method takes none', async () => {
    const sent: unknown[] = [];
    const wallet = { request: async (args: unknown) => (sent.push(args), 'ab'.repeat(32)) };
    await new SnapSigner('npm:@sigport/nostr-snap', async () => wallet).getPublicKey();
    expect(sent).toEqual([{ method: 'wallet_invokeSnap', params: { snapId: 'npm:@sigport/nostr-snap', request: { method: 'getPublicKey' } } }]);
    expect('params' in (sent[0] as { params: { request: object } }).params.request).toBe(false);
  });
});
