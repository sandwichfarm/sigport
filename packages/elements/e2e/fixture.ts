// A hermetic page for the transition tests: every built-in adapter, but the remote signer's
// pairing and relay checks are faked, so nothing touches the network and timing is steady.
import { createSigport, type Adapter, type View } from '@sigport/core';
import { all } from '@sigport/core/all';
// Imported by name: the package marks only its built files as having side effects, so a bare import would be dropped.
import { SigportButton, SigportSignIn } from '../src/define.js';
import { builtInAnimations } from '../src/motion.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const URI = `nostrconnect://${'ab'.repeat(32)}?relay=wss%3A%2F%2Frelay.example&secret=${'0'.repeat(16)}&name=fixture`;

/** How long the fake relay check and the fake pairing take, in ms. A test can make the code arrive late. */
const delays = { probe: 10, pairing: 40 };

function fake(adapter: Adapter): Adapter {
  if (adapter.id !== 'remote') return adapter;
  const original = adapter.view!;
  return {
    ...adapter,
    view: (app) => {
      const view: View = typeof original === 'function' ? original(app) : original;
      return { ...view, pairing: { ...view.pairing!, relays: ['wss://relay.example', 'wss://backup.example'], start: async () => (await sleep(delays.pairing), { uri: URI, account: new Promise(() => {}) }) } };
    },
  };
}

export interface MountOptions {
  readonly tag?: 'sigport-signin' | 'sigport-button';
  readonly attributes?: Record<string, string>;
  readonly style?: string;
  readonly delays?: Partial<typeof delays>;
}

async function mount({ tag = 'sigport-signin', attributes = {}, style = '', delays: wanted = {} }: MountOptions = {}): Promise<SigportSignIn | SigportButton> {
  Object.assign(delays, { probe: 10, pairing: 40 }, wanted);
  document.querySelector('#stage')!.replaceChildren();
  const element = document.createElement(tag) as SigportSignIn;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.setAttribute('style', style);
  element.sigport = createSigport({ adapters: all().map(fake), storage: null, scope: {} as never, waitMs: 5, probeRelay: async () => (await sleep(delays.probe), 42) });
  document.querySelector('#stage')!.append(element);
  await element.sigport.detect();
  await element.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return element;
}

Object.assign(globalThis, { mount, SigportButton, SigportSignIn, builtInAnimations });
