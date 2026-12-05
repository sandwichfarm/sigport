import { createSigport, defineAdapter, type PageScope } from '@sigport/core';
import { all } from '@sigport/core/all';
import { PrivateKeySigner } from 'applesauce-signers';
import { describe, expect, it } from 'vitest';
import '../src/define.js';
import { appsHidden, hideAppsConverter, type SigportSignIn } from '../src/signin.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(scope: PageScope): Promise<SigportSignIn> {
  const element = document.createElement('sigport-signin') as SigportSignIn;
  element.sigport = createSigport({ adapters: all(), storage: null, scope, waitMs: 5 });
  document.body.append(element);
  await element.sigport.detect();
  await element.updateComplete;
  return element;
}

const rows = (element: SigportSignIn) => [...element.shadowRoot!.querySelectorAll<HTMLButtonElement>('.pane.list button.row')];

describe('<sigport-signin>', () => {
  it('lists the ways to sign in, the extension first when there is one, and signs in with it', async () => {
    const key = new PrivateKeySigner();
    const nostr = { getPublicKey: () => key.getPublicKey(), signEvent: (t: never) => key.signEvent(t) };
    Object.assign(globalThis, { nostr });
    const element = await mount({ nostr, alby: {} } as unknown as PageScope);
    const ids = rows(element).map((row) => row.dataset.adapter);
    expect(ids[0]).toBe('extension');
    expect(ids).toContain('remote');
    expect(rows(element)[0]!.textContent).toContain('Alby is ready in this browser');

    const signedIn = new Promise<string>((resolve) => element.addEventListener('sigport-signin', (event) => resolve((event as CustomEvent).detail.account.pubkey)));
    rows(element)[0]!.click();
    expect(await signedIn).toBe(await key.getPublicKey());
    delete (globalThis as Record<string, unknown>).nostr;
    element.remove();
  });

  it('slides to the extension list when none is installed', async () => {
    const element = await mount({} as PageScope);
    const extensionRow = rows(element).find((row) => row.dataset.adapter === 'extension')!;
    expect(extensionRow.disabled).toBe(false);
    extensionRow.click();
    await tick();
    await element.updateComplete;
    const detail = element.shadowRoot!.querySelector('.pane.detail')!;
    expect(element.shadowRoot!.querySelector('.track')!.classList.contains('deep')).toBe(true);
    expect(detail.textContent).toContain('Browser extensions');
    expect(detail.textContent).toContain('nos2x');
    expect(detail.querySelector('a.side[href*="getalby"]')).not.toBeNull();
    element.remove();
  });

  it('draws an adapter form from its view and shows errors in plain words', async () => {
    const element = await mount({} as PageScope);
    await element.sigport!.choose('readonly');
    await element.updateComplete;
    const input = element.shadowRoot!.querySelector<HTMLInputElement>('.pane.detail input[name="person"]')!;
    expect(input).not.toBeNull();
    input.value = 'nope';
    element.shadowRoot!.querySelector<HTMLFormElement>('.pane.detail form')!.requestSubmit();
    await tick();
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('.pane.detail .error')?.textContent).toMatch(/not an identity/);
    element.remove();
  });

  it('names every field in compact mode, where the labels are hidden', async () => {
    const element = await mount({} as PageScope);
    element.compact = true;
    await element.updateComplete;
    const checked: string[] = [];
    for (const adapter of element.sigport!.adapters) {
      try {
        await element.sigport!.choose(adapter.id);
      } catch {
        continue;
      }
      await tick();
      await element.updateComplete;
      for (const input of element.shadowRoot!.querySelectorAll<HTMLInputElement>('.pane.detail form input')) {
        checked.push(`${adapter.id}:${input.name}`);
        expect(input.placeholder, `${adapter.id}:${input.name} has no visible name`).not.toBe('');
      }
      element.sigport!.back();
    }
    expect(checked).toContain('local:password');
    expect(checked).toContain('local:confirm');
    element.remove();
  });
  it('reads hide-apps as all adapters or a list of them', () => {
    expect(hideAppsConverter.fromAttribute(null)).toBe(false);
    expect(hideAppsConverter.fromAttribute('')).toBe(true);
    expect(hideAppsConverter.fromAttribute('extension, remote')).toEqual(['extension', 'remote']);
    expect(appsHidden(true, 'remote')).toBe(true);
    expect(appsHidden(['extension'], 'remote')).toBe(false);
    expect(appsHidden('extension', 'extension')).toBe(true);
  });

  it('hides one adapter\'s apps: a missing extension is disabled and links to NIP-07', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.setAttribute('hide-apps', 'extension');
    document.body.append(element);
    await element.updateComplete;
    await element.sigport!.detect();
    await element.updateComplete;
    expect(element.sigport!.adapter('extension')?.catalog?.length ?? 0).toBe(0);
    expect(element.sigport!.adapter('remote')?.catalog?.length).toBeGreaterThan(0);
    const extensionRow = rows(element).find((row) => row.dataset.adapter === 'extension')!;
    expect(extensionRow.disabled).toBe(true);
    expect(extensionRow.textContent).toContain('None found');
    expect(extensionRow.closest('li')!.querySelector('a.side[href*="07.md"]')).not.toBeNull();
    element.remove();
  });

  it('draws no chevrons, and side squares only where asked', async () => {
    const element = await mount({} as PageScope);
    const list = () => element.shadowRoot!.querySelector('.pane.list')!;
    expect(list().querySelector('.chev')).not.toBeNull();
    element.hideChevrons = true;
    await element.updateComplete;
    expect(list().querySelector('.chev')).toBeNull();

    // Every row the plan gives a side to: usable ones only lose theirs under `disabled`.
    // A usable wallet with an info link gets a square too, until `disabled`.
    const wallet = defineAdapter({ id: 'wallet', kind: 'wallet', label: 'Wallet', note: 'Test', links: { info: 'https://example.com/wallet' }, detect: () => 'ready', connect: async () => { throw new Error('unused'); } });
    element.hideApps = 'extension';
    element.sigport = createSigport({ adapters: [wallet, ...all({ extension: { apps: false } })], storage: null, scope: {} as PageScope, waitMs: 5 });
    await element.updateComplete;
    await element.sigport.detect();
    await element.updateComplete;
    const sides = () => [...list().querySelectorAll('.side')].map((side) => (side.closest('li')!.querySelector('button.row') as HTMLButtonElement).disabled);
    expect(sides()).toContain(true);
    expect(sides()).toContain(false);
    expect(list().querySelector('a.side[href="https://example.com/wallet"]')).not.toBeNull();
    element.sides = 'disabled';
    await element.updateComplete;
    expect(sides().length).toBeGreaterThan(0);
    expect(sides().every(Boolean)).toBe(true);
    expect(list().querySelector('a.side[href="https://example.com/wallet"]')).toBeNull();
    element.sides = 'none';
    await element.updateComplete;
    expect(sides()).toEqual([]);
    element.remove();
  });

  it('names each row\'s emphasis, adapter and state as parts', async () => {
    const element = await mount({} as PageScope);
    const parts = (id: string) => rows(element).find((row) => row.dataset.adapter === id)!.getAttribute('part')!.split(' ');
    for (const row of rows(element)) {
      const list = row.getAttribute('part')!.split(' ');
      expect(list.slice(0, 3)).toEqual(['row', `row-${[...row.classList].find((c) => ['top', 'likely', 'quiet'].includes(c))}`, `row-${row.dataset.adapter}`]);
    }
    expect(parts('guest')).toContain('row-dashed');
    expect(parts('remote')).not.toContain('row-disabled');
    // No extension and no apps list: the extension row can't be used.
    element.sigport = createSigport({ adapters: all({ extension: { apps: false } }), storage: null, scope: {} as PageScope, waitMs: 5 });
    await element.updateComplete;
    await element.sigport.detect();
    await element.updateComplete;
    expect(parts('extension')).toContain('row-disabled');
    element.remove();
  });

  it('names the list and its items as parts, so a page can lay them out as a grid', async () => {
    const element = await mount({} as PageScope);
    const list = element.shadowRoot!.querySelector('.pane.list ul[part~="list"]')!;
    expect(list).not.toBeNull();
    for (const row of rows(element)) {
      const emphasis = [...row.classList].find((c) => ['top', 'likely', 'quiet'].includes(c));
      expect(row.closest('li')!.getAttribute('part')).toBe(`item item-${emphasis}`);
    }
    const toggle = list.querySelector('li.toggle');
    if (toggle) expect(toggle.getAttribute('part')).toBe('item item-toggle');
    element.remove();
  });

  it('names each adapter\'s tile as a part', async () => {
    const element = await mount({} as PageScope);
    const remote = rows(element).find((row) => row.dataset.adapter === 'remote')!;
    expect(remote.querySelector('.tile')!.getAttribute('part')).toBe('tile tile-remote');
    element.remove();
  });

  it('lets the page name an account through a slot', async () => {
    const element = await mount({} as PageScope);
    const pubkey = 'ab'.repeat(32);
    await element.sigport!.choose('readonly');
    await element.sigport!.run('continue', { person: pubkey });
    await tick();
    await element.updateComplete;
    const slot = element.shadowRoot!.querySelector<HTMLSlotElement>(`.pane.list h2 slot[name="account-${pubkey}"]`);
    expect(slot).not.toBeNull();
    expect(slot!.textContent).toContain(pubkey.slice(0, 8));
    element.remove();
  });
  it('puts the paste field first when asked', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.setAttribute('manual-pairing', '');
    element.setAttribute('paste-first', '');
    element.setAttribute('hide-chevrons', '');
    document.body.append(element);
    await element.updateComplete;
    await element.sigport!.detect();
    await element.sigport!.choose('remote');
    await tick();
    await element.updateComplete;
    const detail = element.shadowRoot!.querySelector('.pane.detail')!;
    const form = detail.querySelector('form')!;
    const pair = [...detail.querySelectorAll('button.row')].find((row) => row.textContent?.includes('Show a pairing code'))!;
    expect(form).not.toBeNull();
    expect(pair).not.toBeUndefined();
    expect(form.compareDocumentPosition(pair) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(detail.textContent).toContain('or pair from the signer');
    expect(pair.querySelector('.chev')).toBeNull();
    element.remove();
  });
});
