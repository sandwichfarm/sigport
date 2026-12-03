import { describe, expect, it } from 'vitest';
import { all } from '../src/all.js';
import { passkey } from '../src/adapters/passkey/index.js';
import { PasskeyAccount, createPasskeyAccount, needsUnlock, usePasskeyAccount, type PasskeyCredentials, type PasskeyDerivation } from '../src/adapters/passkey/signer.js';
import { createSigport } from '../src/sigport.js';
import type { PageScope } from '../src/types.js';
import * as kernl from './fixtures/kernl-passkey.js';

const KERNL: PasskeyDerivation = { salt: 'kernl passkey identity v1', info: 'kernl secp256k1 key v1', rpName: 'kernl' };

/** A fake authenticator: each passkey has an id and a PRF secret; `prfOnCreate` says whether creation returns it. */
function authenticator(options: { prfOnCreate?: boolean; prf?: boolean } = {}) {
  const passkeys = new Map<string, Uint8Array>();
  let chosen: string | undefined;
  const result = (id: string, withSecret: boolean, enabled?: boolean) => ({
    rawId: new TextEncoder().encode(id).buffer,
    getClientExtensionResults: () => ({ prf: { ...(enabled === undefined ? {} : { enabled }), ...(withSecret ? { results: { first: passkeys.get(id)!.buffer } } : {}) } }),
  });
  const credentials: PasskeyCredentials = {
    create: async () => {
      const id = `passkey-${passkeys.size + 1}`;
      passkeys.set(id, crypto.getRandomValues(new Uint8Array(32)));
      chosen = id;
      if (options.prf === false) return result(id, false, false) as never;
      return result(id, options.prfOnCreate ?? true, true) as never;
    },
    get: async () => {
      if (!chosen) throw new DOMException('cancelled', 'NotAllowedError');
      return result(chosen, options.prf !== false) as never;
    },
  };
  return { credentials, pick: (id: string | undefined) => (chosen = id), passkeys };
}

describe('passkey accounts (kernl parity)', () => {
  it('a new passkey gives a key that the same passkey gives again', async () => {
    const device = authenticator();
    const made = await createPasskeyAccount('alice', device.credentials);
    const again = await usePasskeyAccount(device.credentials);
    expect(again.pubkey).toBe(made.pubkey);
  });

  it('a passkey whose secret only arrives on use still works', async () => {
    const device = authenticator({ prfOnCreate: false });
    const made = await createPasskeyAccount('alice', device.credentials);
    expect(made.unlocked).toBe(true);
    expect((await usePasskeyAccount(device.credentials)).pubkey).toBe(made.pubkey);
  });

  it('an authenticator without passkey secrets is refused', async () => {
    await expect(createPasskeyAccount('alice', authenticator({ prf: false }).credentials)).rejects.toThrow('unavailable:passkey-secret');
  });

  it('a cancelled passkey prompt is refused', async () => {
    const cancel: PasskeyCredentials = { create: async () => null, get: async () => Promise.reject(new DOMException('no', 'NotAllowedError')) };
    await expect(usePasskeyAccount(cancel)).rejects.toThrow('denied:passkey-cancelled');
    await expect(createPasskeyAccount('alice', cancel)).rejects.toThrow('denied:passkey-cancelled');
  });

  it('a remembered passkey account is locked until its passkey is used', async () => {
    const device = authenticator();
    const made = await createPasskeyAccount('alice', device.credentials);
    const restored = PasskeyAccount.fromJSON(made.toJSON());
    expect(needsUnlock(restored)).toBe(true);
    await expect(restored.signEvent({ kind: 1, content: '', tags: [], created_at: 1 })).rejects.toThrow('denied:passkey-locked');
    await restored.unlock(device.credentials);
    expect(needsUnlock(restored)).toBe(false);
    expect((await restored.signEvent({ kind: 1, content: '', tags: [], created_at: 1 })).pubkey).toBe(made.pubkey);
  });

  it('a different passkey cannot unlock a remembered account', async () => {
    const device = authenticator();
    const alice = await createPasskeyAccount('alice', device.credentials);
    await createPasskeyAccount('bob', device.credentials);
    const restored = PasskeyAccount.fromJSON(alice.toJSON());
    device.pick('passkey-2');
    await expect(restored.unlock(device.credentials)).rejects.toThrow('denied:passkey-mismatch');
  });
});

describe('passkey derivation', () => {
  it("with kernl's strings, gives the key kernl's own code gives", async () => {
    const device = authenticator();
    const ours = await createPasskeyAccount('alice', device.credentials, KERNL);
    const theirs = await kernl.usePasskeyIdentity(device.credentials);
    expect(ours.pubkey).toBe(theirs.pubkey);
  });

  it("with sigport's defaults, gives a different key than kernl's", async () => {
    const device = authenticator();
    const ours = await createPasskeyAccount('alice', device.credentials);
    const theirs = await kernl.usePasskeyIdentity(device.credentials);
    expect(ours.pubkey).not.toBe(theirs.pubkey);
  });

  it('keeps each adapter’s derivation, however many sessions a page makes', async () => {
    const device = authenticator();
    const kernlKey = (await kernl.createPasskeyIdentity('alice', device.credentials)).pubkey;
    const storage = new Map<string, string>();
    const memory = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
    const session = createSigport({ adapters: [passkey({ ...KERNL, credentials: () => device.credentials })], storage: memory, scope: {} as PageScope });
    // A second session with default settings must not change the first one's keys.
    createSigport({ adapters: all(), storage: null, scope: {} as PageScope });
    await session.choose('passkey');
    await session.run('use');
    expect(session.getState().active?.pubkey).toBe(kernlKey);

    // Restored from storage, it unlocks with kernl's derivation too.
    const restoredSession = createSigport({ adapters: [passkey({ ...KERNL, credentials: () => device.credentials })], storage: memory, scope: {} as PageScope });
    createSigport({ adapters: all(), storage: null, scope: {} as PageScope });
    const restored = restoredSession.getState().active!;
    expect(needsUnlock(restored)).toBe(true);
    await restoredSession.resume(restored);
    expect(restoredSession.getState().error).toBeNull();
    expect(needsUnlock(restored)).toBe(false);
  });
});

describe('pairing', () => {
  it('going back while waiting for a signer is not an error', async () => {
    const { defineAdapter } = await import('../src/define.js');
    let started!: () => void;
    const waiting = new Promise<void>((resolve) => (started = resolve));
    const pairs = defineAdapter({
      id: 'pairs',
      kind: 'remote',
      label: 'Pairs',
      note: '',
      view: {
        title: 'Pair',
        pairing: {
          label: 'Show a pairing code',
          start: async ({ signal }) => {
            started();
            return { uri: 'nostrconnect://x', account: new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('relay subscription aborted')))) };
          },
        },
      },
    });
    const session = createSigport({ adapters: [pairs], storage: null, scope: {} as PageScope });
    await session.choose('pairs');
    const pairing = session.startPairing();
    await waiting;
    await Promise.resolve();
    expect(session.getState().pairing?.uri).toBe('nostrconnect://x');
    session.back();
    await pairing;
    expect(session.getState().error).toBeNull();
    expect(session.getState().busy).toBe(false);
    expect(session.getState().screen).toEqual({ name: 'list' });
  });
});
