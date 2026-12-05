import { createSigport, type PageScope } from '@sigport/core';
import { remote } from '@sigport/core/adapters/remote';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/define.js';
import type { SigportSignIn } from '../src/signin.js';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
afterEach(() => (document.body.innerHTML = ''));

/** A remote signer whose pairing never touches the network: relays in `down` do not answer. */
function session(down: string[] = [], suggest = false) {
  const real = remote({ relays: ['wss://a.example', 'wss://b.example'] });
  const view = real.view as (app: never) => import('@sigport/core').View;
  const adapter = {
    ...real,
    view: (app: never) => ({ ...view(app), pairing: { ...view(app).pairing!, start: async ({ relay }: { relay?: string }) => ({ uri: `nostrconnect://abc?relay=${relay}`, account: new Promise<never>(() => undefined) }) } }),
  };
  const report = (url: string) => finalizeEvent({ kind: 30166, created_at: Math.floor(Date.now() / 1000) - 60, tags: [['d', url], ['rtt-open', '41']], content: '{"name":"Primal"}' }, generateSecretKey());
  return createSigport({
    adapters: [adapter],
    storage: null,
    scope: {} as PageScope,
    probeRelay: async (url) => (down.includes(url) ? Promise.reject(new Error('down')) : 12),
    ...(suggest ? { relaySuggestions: { source: async () => [report('wss://relay.primal.net')] } } : {}),
  });
}

async function mount(sigport: ReturnType<typeof session>): Promise<SigportSignIn> {
  const element = document.createElement('sigport-signin') as SigportSignIn;
  element.sigport = sigport;
  document.body.append(element);
  await element.updateComplete;
  await sigport.choose('remote');
  await tick(10);
  await element.updateComplete;
  return element;
}

const root = (element: SigportSignIn) => element.shadowRoot!;

describe('remote signer relays in the panel', () => {
  it('names the relay that answered under a code that is also a link', async () => {
    const element = await mount(session(['wss://a.example']));
    const link = root(element).querySelector<HTMLAnchorElement>('a.qr-code')!;
    expect(link.getAttribute('href')).toBe('nostrconnect://abc?relay=wss://b.example');
    expect(root(element).querySelector('.relay-line')!.textContent).toContain('b.example');
  });

  it('with no relay answering, offers to try again or change the relays', async () => {
    const element = await mount(session(['wss://a.example', 'wss://b.example']));
    expect(root(element).querySelector('a.qr-code')).toBeNull();
    expect(root(element).querySelector('[role=alert]')!.textContent).toContain('None of the pairing relays answered');
    expect(root(element).textContent).toContain('Change relays');
  });

  it('Change opens the relays pane; adding, reordering and using them makes a new code', async () => {
    const sigport = session();
    const element = await mount(sigport);
    root(element).querySelector<HTMLButtonElement>('.relay-line .chip')!.click();
    await element.updateComplete;
    await tick(5);
    const pane = root(element).querySelector('sigport-relays') as HTMLElement & { updateComplete: Promise<unknown> };
    await pane.updateComplete;
    const rows = () => [...pane.querySelectorAll('.relay-row code')].map((node) => node.textContent);
    expect(rows()).toEqual(['a.example', 'b.example']);

    const input = pane.querySelector<HTMLInputElement>('#relay-input')!;
    input.value = 'mine.example';
    input.dispatchEvent(new InputEvent('input'));
    pane.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick(5);
    await pane.updateComplete;
    expect(rows()).toEqual(['a.example', 'b.example', 'mine.example']);

    // Move the new one to the top with the keyboard-reachable buttons.
    pane.querySelectorAll<HTMLButtonElement>('.relay-row')[2]!.querySelector<HTMLButtonElement>('[title="Move up"]')!.click();
    await pane.updateComplete;
    pane.querySelectorAll<HTMLButtonElement>('.relay-row')[1]!.querySelector<HTMLButtonElement>('[title="Move up"]')!.click();
    await pane.updateComplete;
    expect(rows()).toEqual(['mine.example', 'a.example', 'b.example']);

    [...pane.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Use these relays'))!.click();
    await tick(10);
    await element.updateComplete;
    expect(sigport.pairingRelays()).toEqual(['wss://mine.example', 'wss://a.example', 'wss://b.example']);
    expect(root(element).querySelector<HTMLAnchorElement>('a.qr-code')!.getAttribute('href')).toContain('mine.example');
  });

  it('a relay that does not answer is not added', async () => {
    const sigport = session(['wss://dead.example']);
    const element = await mount(sigport);
    sigport.openRelays();
    await tick(5);
    await element.updateComplete;
    const pane = root(element).querySelector('sigport-relays') as HTMLElement & { updateComplete: Promise<unknown> };
    const input = pane.querySelector<HTMLInputElement>('#relay-input')!;
    input.value = 'dead.example';
    input.dispatchEvent(new InputEvent('input'));
    pane.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick(5);
    await pane.updateComplete;
    expect(pane.querySelector('[role=alert]')!.textContent).toContain('dead.example did not answer');
    expect(pane.querySelectorAll('.relay-row')).toHaveLength(2);
  });

  it('suggests relays from monitors only when turned on', async () => {
    for (const suggest of [false, true]) {
      const sigport = session([], suggest);
      const element = await mount(sigport);
      sigport.openRelays();
      await tick(5);
      await element.updateComplete;
      const pane = root(element).querySelector('sigport-relays') as HTMLElement & { updateComplete: Promise<unknown> };
      const input = pane.querySelector<HTMLInputElement>('#relay-input')!;
      input.value = 'relay.pri';
      input.dispatchEvent(new InputEvent('input'));
      const options = async () => {
        await pane.updateComplete;
        return [...pane.querySelectorAll('[role=option] code')].map((node) => node.textContent);
      };
      // Reading the monitor report checks its signature, which can take a while on a slow runner.
      if (suggest) await vi.waitFor(async () => expect(await options()).toEqual(['relay.primal.net']), { timeout: 3000, interval: 20 });
      else {
        await tick(50);
        expect(await options()).toEqual([]);
      }
      document.body.innerHTML = '';
    }
  });

  it('reads apps-limit as a number, auto or none', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    for (const [value, read] of [['3', 3], ['auto', 'auto'], ['none', 'none'], ['nonsense', undefined]] as const) {
      element.setAttribute('apps-limit', value);
      expect(element.appsLimit).toBe(read);
    }
  });
});
