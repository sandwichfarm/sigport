import { createSigport, type PageScope } from '@sigport/core';
import { remote } from '@sigport/core/adapters/remote';
import type { View } from '@sigport/core';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/define.js';
import type { SigportSignIn } from '../src/signin.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
afterEach(() => (document.body.innerHTML = ''));


const root = (element: SigportSignIn) => element.shadowRoot!;

describe('apps and pairing settings', () => {
  it('the remote signer view shows its code without a click', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    let starts = 0;
    const real = remote();
    const view = real.view as (app: never) => View;
    const pairsLocally = { ...real, view: (app: never) => ({ ...view(app), pairing: { ...view(app).pairing!, start: async () => (starts++, { uri: 'nostrconnect://test', account: new Promise<never>(() => undefined) }) } }) };
    const session = createSigport({ adapters: [pairsLocally], storage: null, scope: {} as PageScope, probeRelay: async () => 5 });
    element.sigport = session;
    document.body.append(element);
    await element.updateComplete;
    await session.choose('remote');
    await tick();
    await element.updateComplete;
    expect(starts).toBe(1);
    expect(root(element).querySelector('.qr-code > svg')).not.toBeNull();
  });

  it('manual-pairing waits for the click', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.setAttribute('manual-pairing', '');
    document.body.append(element);
    await element.updateComplete;
    await element.sigport!.choose('remote');
    await tick();
    await element.updateComplete;
    expect(element.sigport!.getState().pairing).toBeNull();
    expect(root(element).querySelector('figure.qr')).toBeNull();
    expect(root(element).textContent).toContain('Show a pairing code');
  });

  it('apps-limit lists that many, then a Show more with its own words', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.setAttribute('apps-limit', '2');
    element.setAttribute('apps-more', 'All {count} others');
    element.setAttribute('manual-pairing', '');
    document.body.append(element);
    await element.updateComplete;
    await element.sigport!.choose('remote');
    await element.updateComplete;
    const more = root(element).querySelector<HTMLButtonElement>('button.more')!;
    expect(more.textContent).toContain('All 4 others');
    expect(root(element).querySelectorAll('a.row')).toHaveLength(2);
    more.click();
    await element.updateComplete;
    expect(root(element).querySelectorAll('a.row')).toHaveLength(6);
    expect(root(element).querySelector('button.more')).toBeNull();
  });

  it('hide-apps drops the signer apps section', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.setAttribute('hide-apps', '');
    element.setAttribute('manual-pairing', '');
    document.body.append(element);
    await element.updateComplete;
    await element.sigport!.choose('remote');
    await element.updateComplete;
    expect(root(element).querySelectorAll('a.row')).toHaveLength(0);
    expect(element.sigport!.adapter('remote')!.catalog).toEqual([]);
  });
});
