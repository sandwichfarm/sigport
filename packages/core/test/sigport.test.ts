import { PrivateKeySigner } from 'applesauce-signers';
import { describe, expect, it } from 'vitest';
import { all } from '../src/all.js';
import { extension, hasSigningExtension } from '../src/adapters/extension/index.js';
import { guest } from '../src/adapters/guest/index.js';
import { locatePerson, locateProfile, readonly } from '../src/adapters/readonly/index.js';
import { createSigport } from '../src/sigport.js';
import { defineAdapter } from '../src/define.js';
import type { PageScope } from '../src/types.js';

class MemoryStorage {
  data = new Map<string, string>();
  getItem = (key: string) => this.data.get(key) ?? null;
  setItem = (key: string, value: string) => void this.data.set(key, value);
  removeItem = (key: string) => void this.data.delete(key);
}

describe('choosing adapters', () => {
  it('includes all, then excludes some', () => {
    expect(all({ exclude: ['metamask', 'onekey'] }).map((a) => a.id)).toEqual(['extension', 'remote', 'passkey', 'local', 'readonly', 'guest']);
  });

  it('includes exactly the ones named', () => {
    expect(all({ include: ['extension', 'remote'] }).map((a) => a.id)).toEqual(['extension', 'remote']);
    const sigport = createSigport({ adapters: all(), include: ['passkey', 'guest'], storage: null });
    expect(sigport.adapters.map((a) => a.id)).toEqual(['passkey', 'guest']);
  });

  it('takes an explicit list, dropping repeats', () => {
    const sigport = createSigport({ adapters: [extension(), guest(), guest()], exclude: ['extension'], storage: null });
    expect(sigport.adapters.map((a) => a.id)).toEqual(['guest']);
  });
});

describe('a session', () => {
  it('signs in with a browser extension in one click and remembers it', async () => {
    const key = new PrivateKeySigner();
    const scope = { nostr: { getPublicKey: () => key.getPublicKey(), signEvent: (t: never) => key.signEvent(t) } } as unknown as PageScope;
    Object.assign(globalThis, { nostr: (scope as Record<string, unknown>).nostr });
    const storage = new MemoryStorage();
    const signedIn: string[] = [];
    const sigport = createSigport({ adapters: [extension(), guest()], storage, scope, onSignIn: (account) => signedIn.push(account.pubkey) });
    const plan = await sigport.detect();
    expect(plan.shown[0]).toMatchObject({ id: 'extension', emphasis: 'top', usable: true });
    await sigport.choose('extension');
    expect(sigport.getState().error).toBeNull();
    expect(sigport.getState().active?.pubkey).toBe(await key.getPublicKey());
    expect(signedIn).toEqual([await key.getPublicKey()]);
    expect(storage.getItem('sigport:accounts:v1')).toContain('"type":"extension"');
    const again = createSigport({ adapters: [extension()], storage, scope });
    expect(again.getState().active?.pubkey).toBe(await key.getPublicKey());
    delete (globalThis as Record<string, unknown>).nostr;
  });

  it('opens the catalog when the extension is missing', async () => {
    const sigport = createSigport({ adapters: [extension({ apps: [{ id: 'x', name: 'X', platforms: 'Chrome', href: 'https://x', link: 'download' }] })], storage: null, scope: {} as PageScope });
    await sigport.detect();
    await sigport.choose('extension');
    expect(sigport.getState().screen).toEqual({ name: 'catalog', adapter: 'extension' });
    sigport.back();
    expect(sigport.getState().screen).toEqual({ name: 'list' });
  });

  it('never remembers a throwaway account', async () => {
    const storage = new MemoryStorage();
    const sigport = createSigport({ adapters: [guest()], storage, scope: {} as PageScope });
    await sigport.choose('guest');
    expect(sigport.getState().active?.type).toBe('throwaway');
    expect(sigport.getState().accounts).toEqual([]);
    expect(storage.getItem('sigport:accounts:v1')).not.toContain('throwaway');
  });

  it('runs a view action and reports errors in plain words', async () => {
    const sigport = createSigport({ adapters: [readonly()], storage: null, scope: {} as PageScope });
    await sigport.choose('readonly');
    expect(sigport.getState().screen).toEqual({ name: 'view', adapter: 'readonly' });
    await sigport.run('continue', { person: 'not a person' });
    expect(sigport.getState().error).toMatch(/not an identity/);
    await sigport.run('continue', { person: 'ab'.repeat(32) });
    expect(sigport.getState().active?.pubkey).toBe('ab'.repeat(32));
    expect(sigport.getState().screen).toEqual({ name: 'list' });
  });

  it('uses the host lookup when given one', async () => {
    const asked: string[] = [];
    const locate = async (input: string) => {
      asked.push(input);
      if (input !== 'alice') throw new Error('invalid:person');
      return 'cd'.repeat(32);
    };
    const sigport = createSigport({ adapters: [readonly({ locate })], storage: null, scope: {} as PageScope });
    await sigport.choose('readonly');
    await sigport.run('continue', { person: 'bob' });
    expect(sigport.getState().error).toMatch(/not an identity/);
    await sigport.run('continue', { person: 'alice' });
    expect(sigport.getState().active?.pubkey).toBe('cd'.repeat(32));
    expect(asked).toEqual(['bob', 'alice']);
  });

  it('remembers the relays a person was found with', async () => {
    const nprofile = 'nprofile1qy8hwumn8ghj7u3wv4uxzmtsd3jsqgpm7rrrljungc6q0tuh5hj7ue863q73qlheu4vywtzwhx42a7j9n54dxmpg';
    const sigport = createSigport({ adapters: [readonly()], storage: null, scope: {} as PageScope });
    await sigport.choose('readonly');
    await sigport.run('continue', { person: nprofile });
    expect(sigport.getState().active?.metadata).toEqual({ relays: ['wss://r.example'] });
    const hosted = createSigport({ adapters: [readonly({ locate: async () => ({ pubkey: 'EF'.repeat(32), relays: ['wss://h.example'] }) })], storage: null, scope: {} as PageScope });
    await hosted.choose('readonly');
    await hosted.run('continue', { person: 'anyone' });
    expect(hosted.getState().active?.pubkey).toBe('ef'.repeat(32));
    expect(hosted.getState().active?.metadata).toEqual({ relays: ['wss://h.example'] });
  });

  it('keeps those relays when the account is remembered', async () => {
    const nprofile = 'nprofile1qy8hwumn8ghj7u3wv4uxzmtsd3jsqgpm7rrrljungc6q0tuh5hj7ue863q73qlheu4vywtzwhx42a7j9n54dxmpg';
    const storage = new MemoryStorage();
    const first = createSigport({ adapters: [readonly()], storage, scope: {} as PageScope });
    await first.choose('readonly');
    await first.run('continue', { person: nprofile });
    first.destroy();
    const again = createSigport({ adapters: [readonly()], storage, scope: {} as PageScope });
    expect(again.getState().accounts[0]?.metadata).toEqual({ relays: ['wss://r.example'] });
  });

  it('works with a hand-written adapter', async () => {
    const key = new PrivateKeySigner();
    const { PrivateKeyAccount } = await import('applesauce-accounts/accounts');
    const mine = defineAdapter({ id: 'mine', kind: 'wallet', label: 'Mine', note: 'Test', detect: () => 'ready', connect: async () => new PrivateKeyAccount(await key.getPublicKey(), key) });
    const sigport = createSigport({ adapters: [mine], storage: null, scope: {} as PageScope });
    expect((await sigport.detect()).shown[0]).toMatchObject({ id: 'mine', emphasis: 'top' });
    await sigport.choose('mine');
    // A plaintext key is refused, and the person is told so.
    expect(sigport.getState().error).toMatch(/cannot be remembered/);
  });
});

describe('the page', () => {
  it('does not count a wallet at window.nostr as an extension', () => {
    const provider = {};
    expect(hasSigningExtension({ nostr: provider, okxwallet: { nostr: provider } } as unknown as PageScope)).toBe(false);
    expect(hasSigningExtension({ nostr: provider } as unknown as PageScope)).toBe(true);
  });

  it('reads every form of identity', async () => {
    const hex = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
    expect(await locatePerson('npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6')).toBe(hex);
    expect(await locatePerson(hex.toUpperCase())).toBe(hex);
    const fetcher = (async () => ({ json: async () => ({ names: { alice: hex } }) })) as unknown as typeof fetch;
    expect(await locatePerson('alice@example.com', fetcher)).toBe(hex);
    await expect(locatePerson('nobody', fetcher)).rejects.toThrow('invalid:person');
  });

  it('reads bech32 in either case and keeps the relays', async () => {
    const hex = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
    const npub = 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6';
    const nprofile = 'nprofile1qy8hwumn8ghj7u3wv4uxzmtsd3jsqgpm7rrrljungc6q0tuh5hj7ue863q73qlheu4vywtzwhx42a7j9n54dxmpg';
    expect(await locatePerson(npub.toUpperCase())).toBe(hex);
    expect(await locatePerson(`NOSTR:${npub.toUpperCase()}`)).toBe(hex);
    expect(await locatePerson(nprofile.toUpperCase())).toBe(hex);
    await expect(locatePerson('npub180CVV07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6')).rejects.toThrow('invalid:person');
    expect(await locateProfile(nprofile)).toEqual({ pubkey: hex, relays: ['wss://r.example'] });
    expect(await locateProfile(npub)).toEqual({ pubkey: hex, relays: [] });
    const fetcher = (async () => ({ json: async () => ({ names: { alice: hex }, relays: { [hex]: ['wss://a.example', 7] } }) })) as unknown as typeof fetch;
    expect(await locateProfile('alice@example.com', fetcher)).toEqual({ pubkey: hex, relays: ['wss://a.example'] });
  });
});
