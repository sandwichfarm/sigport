import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { ReadonlyAccount } from 'applesauce-accounts/accounts';
import { describe, expect, it } from 'vitest';
import { defineAdapter } from '../src/define.js';
import { discoverRelays, durationMs, matchRelays, relayAddress, suggestionsFrom } from '../src/relays/index.js';
import { createSigport } from '../src/sigport.js';
import type { PageScope } from '../src/types.js';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const PUBKEY = 'f'.repeat(64);

/** A fake relay check: relays in `down` fail, the rest answer in 10 ms. Records open checks. */
function fakeProbe(down: string[] = []) {
  const log = { checked: [] as string[], open: 0 };
  const probe = (url: string, _timeout: number, signal: AbortSignal) =>
    new Promise<number>((resolve, reject) => {
      log.checked.push(url);
      log.open += 1;
      const end = () => (log.open -= 1);
      signal.addEventListener('abort', () => (end(), reject(new Error('aborted'))), { once: true });
      setTimeout(() => {
        if (signal.aborted) return;
        end();
        if (down.includes(url)) reject(new Error('unreachable'));
        else resolve(10);
      }, 5);
    });
  return { probe, log };
}

/** A pairing adapter with relays. `lose()` drops the relay of the latest code. */
function pairsVia(relays: string[]) {
  const started: (string | undefined)[] = [];
  const signals: AbortSignal[] = [];
  let lose = () => {};
  let answer: (pubkey: string) => void = () => {};
  const adapter = defineAdapter({
    id: 'pairs',
    kind: 'remote',
    label: 'Pairs',
    note: '',
    view: {
      title: 'Pair',
      pairing: {
        label: 'Show a pairing code',
        relays,
        start: async ({ relay, signal }) => {
          started.push(relay);
          signals.push(signal);
          const lost = new Promise<void>((resolve) => (lose = resolve));
          const account = new Promise<ReadonlyAccount>((resolve, reject) => {
            answer = (pubkey) => resolve(ReadonlyAccount.fromPubkey(pubkey));
            signal.addEventListener('abort', () => reject(new Error('aborted')));
          });
          return { uri: `nostrconnect://x?relay=${relay}`, account, lost };
        },
      },
    },
  });
  return { adapter, started, signals, lose: () => lose(), answer: (pubkey: string) => answer(pubkey) };
}

const memory = () => {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
};

describe('relay addresses', () => {
  it('adds wss://, keeps only secure relays (and local ones)', () => {
    expect(relayAddress('relay.example.com')).toBe('wss://relay.example.com');
    expect(relayAddress(' WSS://Relay.Example.com/ ')).toBe('wss://relay.example.com');
    expect(relayAddress('wss://relay.example.com/inbox')).toBe('wss://relay.example.com/inbox');
    expect(relayAddress('ws://localhost:7777')).toBe('ws://localhost:7777');
    expect(relayAddress('ws://relay.example.com')).toBeNull();
    expect(relayAddress('https://relay.example.com')).toBeNull();
    expect(relayAddress('nonsense')).toBeNull();
    expect(relayAddress('')).toBeNull();
  });

  it('reads durations', () => {
    expect(durationMs('12h', 0)).toBe(12 * 36e5);
    expect(durationMs('30m', 0)).toBe(18e5);
    expect(durationMs(500, 0)).toBe(500);
    expect(durationMs('soon', 7)).toBe(7);
  });
});

describe('pairing relays', () => {
  it('uses the first relay that answers, and shows how each did', async () => {
    const { probe, log } = fakeProbe(['wss://a.example']);
    const { adapter, started } = pairsVia(['wss://a.example', 'wss://b.example', 'wss://c.example']);
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(30);
    expect(started).toEqual(['wss://b.example']);
    const pairing = session.getState().pairing!;
    expect(pairing.uri).toContain('b.example');
    expect(pairing.relay).toBe('wss://b.example');
    expect(pairing.checks?.map((check) => check.status)).toEqual(['failed', 'ok', 'waiting']);
    expect(log.checked).toEqual(['wss://a.example', 'wss://b.example']);
  });

  it('with no relay answering, shows no code and says so', async () => {
    const { probe } = fakeProbe(['wss://a.example', 'wss://b.example']);
    const { adapter, started } = pairsVia(['wss://a.example', 'wss://b.example']);
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(30);
    expect(started).toEqual([]);
    expect(session.getState().pairing).toBeNull();
    expect(session.getState().error).toContain('None of the pairing relays answered');
  });

  it('going back while relays are checked stops every check', async () => {
    const { probe, log } = fakeProbe();
    const { adapter, started } = pairsVia(['wss://a.example', 'wss://b.example']);
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(1);
    expect(log.open).toBe(1);
    session.back();
    await tick(20);
    expect(log.open).toBe(0);
    expect(started).toEqual([]);
    expect(session.getState().error).toBeNull();
  });

  it('a relay that drops moves the code to the next one, once through the list', async () => {
    const { probe } = fakeProbe();
    const pairs = pairsVia(['wss://a.example', 'wss://b.example']);
    const session = createSigport({ adapters: [pairs.adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(20);
    expect(session.getState().pairing?.relay).toBe('wss://a.example');
    pairs.lose();
    await tick(20);
    expect(pairs.started).toEqual(['wss://a.example', 'wss://b.example']);
    expect(session.getState().pairing?.relay).toBe('wss://b.example');
    // The signer waiting on the lost relay was stopped; the new one still waits.
    expect(pairs.signals.map((signal) => signal.aborted)).toEqual([true, false]);
    pairs.lose();
    await tick(20);
    expect(session.getState().pairing).toBeNull();
    expect(session.getState().error).toContain('None of the pairing relays answered');
  });

  it('signs in when the signer answers', async () => {
    const { probe } = fakeProbe();
    const pairs = pairsVia(['wss://a.example']);
    const session = createSigport({ adapters: [pairs.adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(20);
    pairs.answer(PUBKEY);
    await tick();
    expect(session.getState().active?.pubkey).toBe(PUBKEY);
  });

  it('remembers the person’s relays, uses them first time and next, and resets', async () => {
    const storage = memory();
    const { probe } = fakeProbe();
    const pairs = pairsVia(['wss://a.example']);
    const session = createSigport({ adapters: [pairs.adapter], storage, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(20);
    session.openRelays();
    expect(session.getState().screen).toEqual({ name: 'relays', adapter: 'pairs' });
    session.back();
    expect(session.getState().screen).toEqual({ name: 'view', adapter: 'pairs' });
    expect(session.getState().pairing?.uri).toBeTruthy();
    session.openRelays();
    await session.setPairingRelays(['mine.example', 'junk', 'mine.example']);
    await tick(20);
    expect(session.getState().screen).toEqual({ name: 'view', adapter: 'pairs' });
    expect(session.pairingRelays()).toEqual(['wss://mine.example']);
    expect(pairs.started.at(-1)).toBe('wss://mine.example');
    expect(JSON.parse(storage.map.get('sigport:pairing-relays:v1:pairs')!)).toEqual(['wss://mine.example']);

    const again = createSigport({ adapters: [pairs.adapter], storage, scope: {} as PageScope, probeRelay: probe });
    expect(again.pairingRelays('pairs')).toEqual(['wss://mine.example']);
    expect(again.pairingRelaysChanged('pairs')).toBe(true);

    await session.setPairingRelays(null);
    expect(session.pairingRelays()).toEqual(['wss://a.example']);
    expect(storage.map.has('sigport:pairing-relays:v1:pairs')).toBe(false);
  });

  it('with storage: null, a choice lasts this session only', async () => {
    const { probe } = fakeProbe();
    const pairs = pairsVia(['wss://a.example']);
    const session = createSigport({ adapters: [pairs.adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(20);
    await session.setPairingRelays(['mine.example']);
    expect(session.pairingRelays()).toEqual(['wss://mine.example']);
    expect(createSigport({ adapters: [pairs.adapter], storage: null, scope: {} as PageScope }).pairingRelays('pairs')).toEqual(['wss://a.example']);
  });

  it('destroy while relays are checked leaves no check open', async () => {
    const { probe, log } = fakeProbe();
    const { adapter } = pairsVia(['wss://a.example', 'wss://b.example']);
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope, probeRelay: probe });
    await session.choose('pairs');
    await tick(1);
    expect(log.open).toBe(1);
    session.destroy();
    await tick(20);
    expect(log.open).toBe(0);
  });

  it('a junk stored list falls back to the adapter’s relays', () => {
    const storage = memory();
    storage.setItem('sigport:pairing-relays:v1:pairs', '{"not":"a list"}');
    const { adapter } = pairsVia(['wss://a.example']);
    expect(createSigport({ adapters: [adapter], storage, scope: {} as PageScope }).pairingRelays('pairs')).toEqual(['wss://a.example']);
    storage.setItem('sigport:pairing-relays:v1:pairs', '["https://nope", 7]');
    expect(createSigport({ adapters: [adapter], storage, scope: {} as PageScope }).pairingRelays('pairs')).toEqual(['wss://a.example']);
  });
});

/** A signed monitor report (NIP-66 kind 30166). */
function report(url: string, options: { key?: Uint8Array; age?: number; rtt?: number; tags?: string[][]; content?: string } = {}) {
  return finalizeEvent(
    {
      kind: 30166,
      created_at: Math.floor(Date.now() / 1000) - (options.age ?? 60),
      tags: [['d', url], ...(options.tags?.some((tag) => tag[0] === 'n') ? [] : [['n', 'clearnet']]), ...(options.rtt ? [['rtt-open', String(options.rtt)]] : []), ...(options.tags ?? [])],
      content: options.content ?? '',
    },
    options.key ?? generateSecretKey(),
  );
}

describe('relay suggestions (NIP-66)', () => {
  const since = Math.floor(Date.now() / 1000) - 12 * 3600;

  it('keeps verified, recent, open relays, merged by address', () => {
    const monitorA = generateSecretKey();
    const monitorB = generateSecretKey();
    const forged = { ...report('wss://forged.example', { key: monitorA }), sig: '0'.repeat(128) };
    const suggestions = suggestionsFrom(
      [
        report('wss://fast.example/', { key: monitorA, rtt: 40, content: '{"name":"Fast"}' }),
        report('wss://fast.example', { key: monitorB, rtt: 90 }),
        report('wss://slow.example', { key: monitorA, rtt: 400 }),
        report('wss://old.example', { key: monitorA, age: 13 * 3600 }),
        report('wss://paid.example', { key: monitorA, tags: [['R', 'payment']] }),
        report('wss://tor.example', { key: monitorA, tags: [['n', 'tor']] }),
        report('not a relay', { key: monitorA }),
        forged,
      ],
      { since },
    );
    expect(suggestions.map((entry) => entry.url)).toEqual(['wss://fast.example', 'wss://slow.example']);
    expect(suggestions[0]).toMatchObject({ name: 'Fast', rtt: 40, monitors: 2 });
  });

  it('trusts only the listed monitors when told to', () => {
    const trusted = generateSecretKey();
    const other = generateSecretKey();
    const events = [report('wss://a.example', { key: trusted }), report('wss://b.example', { key: other })];
    const pubkey = events[0]!.pubkey;
    expect(suggestionsFrom(events, { since, authors: [pubkey] }).map((entry) => entry.url)).toEqual(['wss://a.example']);
  });

  it('matches what was typed, host first', () => {
    const list = [
      { url: 'wss://relay.primal.net', monitors: 3, checkedAt: 1 },
      { url: 'wss://nos.lol', monitors: 3, checkedAt: 1, name: 'primal mirror' },
      { url: 'wss://relay.damus.io', monitors: 2, checkedAt: 1 },
    ];
    expect(matchRelays(list, 'relay.pri').map((entry) => entry.url)).toEqual(['wss://relay.primal.net']);
    expect(matchRelays(list, 'primal').map((entry) => entry.url)).toEqual(['wss://relay.primal.net', 'wss://nos.lol']);
    expect(matchRelays(list, 'wss://relay.d').map((entry) => entry.url)).toEqual(['wss://relay.damus.io']);
  });

  it('keeps one report per monitor and relay, the newest', () => {
    const monitor = generateSecretKey();
    const suggestions = suggestionsFrom([report('wss://a.example', { key: monitor, rtt: 300, age: 3600 }), report('wss://a.example', { key: monitor, rtt: 40, age: 60 })], { since });
    expect(suggestions).toEqual([expect.objectContaining({ url: 'wss://a.example', rtt: 40, monitors: 1 })]);
  });

  it('gives nothing, quietly, when monitors fail or have nothing recent', async () => {
    expect(await discoverRelays({ source: async () => Promise.reject(new Error('offline')) })).toEqual([]);
    expect(await discoverRelays({ source: async () => [report('wss://old.example', { age: 48 * 3600 })], maxAge: '12h' })).toEqual([]);
    expect(await discoverRelays({ source: async () => [{ kind: 30166 } as never, null as never] })).toEqual([]);
  });

  it('a session gives suggestions only when turned on', async () => {
    const source = async () => [report('wss://relay.primal.net', { rtt: 40 })];
    const off = createSigport({ adapters: [], storage: null, scope: {} as PageScope });
    expect(off.suggestsRelays).toBe(false);
    expect(await off.suggestRelays('relay')).toEqual([]);
    const on = createSigport({ adapters: [], storage: null, scope: {} as PageScope, relaySuggestions: { source } });
    expect(on.suggestsRelays).toBe(true);
    expect((await on.suggestRelays('relay.pri')).map((entry) => entry.url)).toEqual(['wss://relay.primal.net']);
  });
});
