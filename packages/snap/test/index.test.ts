import { describe, expect, it } from '@jest/globals';
import { assertIsConfirmationDialog, installSnap } from '@metamask/snaps-jest';
import { execFileSync } from 'node:child_process';
import * as nip04 from 'nostr-tools/nip04';
import * as nip44 from 'nostr-tools/nip44';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';

type SignedEvent = { id: string; pubkey: string; sig: string; kind: number; content: string; created_at: number; tags: string[][] };

/** Verified in a plain Node process: noble's byte checks do not hold across the Jest sandbox's realms. */
function verifies(event: SignedEvent): boolean {
  const script = 'import { verifyEvent } from "nostr-tools/pure"; process.stdout.write(String(verifyEvent(JSON.parse(process.argv[1]))));';
  return execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(event)], { cwd: __dirname }).toString() === 'true';
}

const TEMPLATE = { kind: 1, created_at: 1_700_000_000, tags: [['t', 'test']], content: 'hello' };

const PHRASE = 'leader monkey parrot ring guide accident before fence cannon height naive bean';

/** What a NIP-06 client derives from a seed phrase, in a plain Node process as above. */
function nip06PublicKey(phrase: string): string {
  const script = 'import { getPublicKey } from "nostr-tools/pure"; import { privateKeyFromSeedWords } from "nostr-tools/nip06"; process.stdout.write(getPublicKey(privateKeyFromSeedWords(process.argv[1])));';
  return execFileSync(process.execPath, ['--input-type=module', '-e', script, phrase], { cwd: __dirname }).toString();
}

describe('sigport nostr snap', () => {
  it('holds the identity a NIP-06 client derives from the same seed phrase', async () => {
    const { request } = await installSnap({ options: { secretRecoveryPhrase: PHRASE } });
    const key = ((await request({ method: 'getPublicKey' })).response as { result: string }).result;
    expect(key).toBe(nip06PublicKey(PHRASE));
  });

  it('returns the same 64-hex public key every time', async () => {
    const { request } = await installSnap();
    const first = await request({ method: 'getPublicKey' });
    const second = await request({ method: 'getPublicKey' });
    const key = (first.response as { result: string }).result;
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect((second.response as { result: string }).result).toBe(key);
  });

  it('shows the event and signs it once approved', async () => {
    const { request } = await installSnap();
    const pubkey = ((await request({ method: 'getPublicKey' })).response as { result: string }).result;
    const pending = request({ method: 'signEvent', params: { event: TEMPLATE } });
    const ui = await pending.getInterface();
    assertIsConfirmationDialog(ui);
    expect(ui.type).toBe('confirmation');
    await ui.ok();
    const event = ((await pending).response as { result: SignedEvent }).result;
    expect(verifies(event)).toBe(true);
    expect(event.pubkey).toBe(pubkey);
    expect(event.content).toBe('hello');
  });

  it('signs nothing when the person declines', async () => {
    const { request } = await installSnap();
    const pending = request({ method: 'signEvent', params: { event: TEMPLATE } });
    const ui = await pending.getInterface();
    assertIsConfirmationDialog(ui);
    await ui.cancel();
    expect(await pending).toRespondWithError(expect.objectContaining({ code: 4001 }));
  });

  it('refuses a malformed event', async () => {
    const { request } = await installSnap();
    const response = await request({ method: 'signEvent', params: { event: { kind: 'one' } } });
    expect(response).toRespondWithError(expect.objectContaining({ code: -32602 }));
  });

  it('encrypts and decrypts with nip44 and nip04 against a peer', async () => {
    const { request } = await installSnap();
    const own = ((await request({ method: 'getPublicKey' })).response as { result: string }).result;
    const peer = generateSecretKey();
    const peerPub = getPublicKey(peer);
    const sealed = ((await request({ method: 'nip44.encrypt', params: { pubkey: peerPub, plaintext: 'secret' } })).response as { result: string }).result;
    expect(nip44.decrypt(sealed, nip44.getConversationKey(peer, own))).toBe('secret');
    const legacy = await nip04.encrypt(peer, own, 'old secret');
    const opened = ((await request({ method: 'nip04.decrypt', params: { pubkey: peerPub, ciphertext: legacy } })).response as { result: string }).result;
    expect(opened).toBe('old secret');
  });

  it('names the asking site and shows the content in the confirmation', async () => {
    const { request } = await installSnap();
    const pending = request({ method: 'signEvent', params: { event: TEMPLATE }, origin: 'https://app.example' });
    const ui = await pending.getInterface();
    assertIsConfirmationDialog(ui);
    const shown = JSON.stringify(ui.content);
    expect(shown).toContain('https://app.example');
    expect(shown).toContain('kind 1 event');
    expect(shown).toContain('hello');
    await ui.cancel();
    await pending;
  });

  it('cuts long content to 600 characters in the confirmation, but signs all of it', async () => {
    const { request } = await installSnap();
    const content = 'x'.repeat(700);
    const pending = request({ method: 'signEvent', params: { event: { ...TEMPLATE, content } } });
    const ui = await pending.getInterface();
    assertIsConfirmationDialog(ui);
    expect(JSON.stringify(ui.content)).toContain(`${'x'.repeat(600)}…`);
    expect(JSON.stringify(ui.content)).not.toContain('x'.repeat(601));
    await ui.ok();
    expect(((await pending).response as { result: SignedEvent }).result.content).toBe(content);
  });

  it('signs only the template: a forged pubkey, id or sig cannot change it', async () => {
    const { request } = await installSnap();
    const own = ((await request({ method: 'getPublicKey' })).response as { result: string }).result;
    const forged = { ...TEMPLATE, pubkey: 'ff'.repeat(32), id: '00'.repeat(32), sig: '11'.repeat(64) };
    const pending = request({ method: 'signEvent', params: { event: forged } });
    const ui = await pending.getInterface();
    assertIsConfirmationDialog(ui);
    await ui.ok();
    const event = ((await pending).response as { result: SignedEvent }).result;
    expect(event.pubkey).toBe(own);
    expect(event.id).not.toBe(forged.id);
    expect(verifies(event)).toBe(true);
  });

  it('refuses tags that are not arrays of strings, and a fractional created_at', async () => {
    const { request } = await installSnap();
    for (const event of [{ ...TEMPLATE, tags: [['p', 1]] }, { ...TEMPLATE, tags: 'p' }, { ...TEMPLATE, created_at: 1.5 }, { ...TEMPLATE, content: 7 }]) {
      expect(await request({ method: 'signEvent', params: { event } })).toRespondWithError(expect.objectContaining({ code: -32602 }));
    }
  });

  it('refuses a peer key that is not 64 lowercase hex characters', async () => {
    const { request } = await installSnap();
    for (const pubkey of ['abc', 'AB'.repeat(32), 42, undefined]) {
      for (const method of ['nip44.encrypt', 'nip04.encrypt']) {
        const response = await request({ method, params: { pubkey, plaintext: 'hi' } as never });
        expect(response).toRespondWithError(expect.objectContaining({ code: -32602 }));
      }
    }
  });

  it('decrypts what a peer encrypts with nip44, and encrypts nip04 for a peer', async () => {
    const { request } = await installSnap();
    const own = ((await request({ method: 'getPublicKey' })).response as { result: string }).result;
    const peer = generateSecretKey();
    const peerPub = getPublicKey(peer);
    const fromPeer = nip44.encrypt('to the snap', nip44.getConversationKey(peer, own));
    const opened = ((await request({ method: 'nip44.decrypt', params: { pubkey: peerPub, ciphertext: fromPeer } })).response as { result: string }).result;
    expect(opened).toBe('to the snap');
    const legacy = ((await request({ method: 'nip04.encrypt', params: { pubkey: peerPub, plaintext: 'legacy' } })).response as { result: string }).result;
    expect(await nip04.decrypt(peer, own, legacy)).toBe('legacy');
  });

  it('answers an unknown method with method-not-found', async () => {
    const { request } = await installSnap();
    expect(await request({ method: 'getRelays' })).toRespondWithError(expect.objectContaining({ code: -32601 }));
  });
});
