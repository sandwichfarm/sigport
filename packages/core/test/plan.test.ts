import { describe, expect, it } from 'vitest';
import { all } from '../src/all.js';
import { planSignIn } from '../src/plan.js';
import type { Availability, Detected } from '../src/types.js';

/**
 * kernl's sign-in-options.feature, ported: the same pages must give the same
 * list. Ids map kernl's method names to sigport's adapter ids.
 */
const KERNL_NAME: Record<string, string> = { local: 'create', guest: 'look' };
const name = (id: string): string => KERNL_NAME[id] ?? id;

function page(found: { extension: boolean; metamask: Availability; onekey: Availability; okx: Availability; passkey: Availability }): Detected[] {
  return all().map((adapter) => {
    const availability: Availability =
      adapter.id === 'extension' ? (found.extension ? 'ready' : 'missing') : adapter.id in found ? found[adapter.id as keyof typeof found] as Availability : 'ready';
    return { id: adapter.id, kind: adapter.kind, availability, ...(adapter.links ? { links: adapter.links } : {}) };
  });
}

const shown = (detected: Detected[]): string => planSignIn(detected).shown.map((row) => `${name(row.id)}:${row.emphasis}`).join(', ');
const others = (detected: Detected[]): string => planSignIn(detected).others.map((row) => `${name(row.id)}:${row.link?.kind}`).join(', ');

describe('sign-in options in the order a person most likely wants (kernl parity)', () => {
  it('a person with a signing extension sees the extension first', () => {
    const detected = page({ extension: true, metamask: 'ready', onekey: 'ready', okx: 'missing', passkey: 'ready' });
    expect(shown(detected)).toBe('extension:top, remote:likely, metamask:likely, onekey:likely, passkey:quiet, create:quiet, readonly:quiet, look:quiet');
    expect(others(detected)).toBe('okx:download');
  });

  it('a person with wallets and no extension sees the wallets first', () => {
    const detected = page({ extension: false, metamask: 'ready', onekey: 'ready', okx: 'missing', passkey: 'ready' });
    expect(shown(detected)).toBe('metamask:top, onekey:likely, passkey:likely, look:likely, create:quiet, remote:quiet, readonly:quiet, extension:quiet');
    const extensionRow = planSignIn(detected).shown.at(-1)!;
    expect(extensionRow.usable).toBe(false);
    expect(extensionRow.link?.kind).toBe('info');
    expect(others(detected)).toBe('okx:download');
  });

  it('a newcomer sees a passkey first', () => {
    const detected = page({ extension: false, metamask: 'outdated', onekey: 'missing', okx: 'unsupported', passkey: 'ready' });
    expect(shown(detected)).toBe('passkey:top, look:likely, create:likely, remote:quiet, readonly:quiet, extension:quiet');
    expect(others(detected)).toBe('metamask:download, onekey:download, okx:info');
  });

  it('a newcomer without passkeys starts by looking around', () => {
    const detected = page({ extension: false, metamask: 'unsupported', onekey: 'missing', okx: 'missing', passkey: 'unsupported' });
    expect(shown(detected)).toBe('look:top, create:likely, remote:quiet, readonly:quiet, extension:quiet');
    expect(others(detected)).toBe('metamask:info, onekey:download, okx:download, passkey:info');
  });
});
