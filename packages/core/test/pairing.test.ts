import { describe, expect, it } from 'vitest';
import { defineAdapter } from '../src/define.js';
import { createSigport } from '../src/sigport.js';
import { ReadonlyAccount } from 'applesauce-accounts/accounts';
import { PrivateKeySigner } from 'applesauce-signers';
import type { PageScope } from '../src/types.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A remote-signer-like adapter: a pairing code, and a pasted code as a form. Records what happens to each pairing. */
function pairs(auto?: boolean) {
  const log = { starts: 0, aborted: 0 };
  const adapter = defineAdapter({
    id: 'pairs',
    kind: 'remote',
    label: 'Pairs',
    note: '',
    view: {
      title: 'Pair',
      fields: [{ name: 'code', label: 'Code' }],
      actions: [{ id: 'connect', label: 'Connect', fields: ['code'], run: async () => ReadonlyAccount.fromPubkey(await new PrivateKeySigner().getPublicKey()) }],
      pairing: {
        label: 'Show a pairing code',
        ...(auto === undefined ? {} : { auto }),
        start: async ({ signal }) => {
          log.starts += 1;
          signal.addEventListener('abort', () => (log.aborted += 1));
          return { uri: `nostrconnect://${log.starts}`, account: new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) };
        },
      },
    },
  });
  return { adapter, log };
}

describe('pairing', () => {
  it('opening the view shows the code without a click', async () => {
    const { adapter, log } = pairs();
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope });
    await session.choose('pairs');
    await tick();
    expect(session.getState().pairing?.uri).toBe('nostrconnect://1');
    expect(log.starts).toBe(1);
    expect(session.getState().busy).toBe(false);
  });

  it('with auto: false, waits for startPairing()', async () => {
    const { adapter, log } = pairs(false);
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope });
    await session.choose('pairs');
    await tick();
    expect(session.getState().pairing).toBeNull();
    expect(log.starts).toBe(0);
    void session.startPairing();
    await tick();
    expect(session.getState().pairing?.uri).toBe('nostrconnect://1');
  });

  it('signing in with a pasted code stops the pairing wait', async () => {
    const { adapter, log } = pairs();
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope });
    await session.choose('pairs');
    await tick();
    await session.run('connect', { code: 'bunker://x' });
    expect(session.getState().error).toBeNull();
    expect(session.getState().active).not.toBeNull();
    expect(log.aborted).toBe(1);
    expect(session.getState().pairing).toBeNull();
    expect(session.getState().error).toBeNull();
    expect(session.getState().busy).toBe(false);
  });

  it('going back while waiting is not an error', async () => {
    const { adapter, log } = pairs();
    const session = createSigport({ adapters: [adapter], storage: null, scope: {} as PageScope });
    await session.choose('pairs');
    await tick();
    session.back();
    await tick();
    expect(log.aborted).toBe(1);
    expect(session.getState().error).toBeNull();
    expect(session.getState().pairing).toBeNull();
    expect(session.getState().screen).toEqual({ name: 'list' });
  });
});
