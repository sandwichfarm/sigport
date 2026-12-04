import { describe, expect, it } from 'vitest';
import { extension } from '../src/adapters/extension/index.js';
import { remote } from '../src/adapters/remote/index.js';
import { describeCatalog, describeRows } from '../src/present.js';
import { createSigport } from '../src/sigport.js';
import { editApps, extensions, signers } from '../src/index.js';
import type { PageScope } from '../src/types.js';

describe('apps', () => {
  it('lists the @sigport/apps defaults', () => {
    expect(extension().catalog).toBe(extensions);
    expect(remote().catalog).toBe(signers);
  });

  it('takes a list, a function of the defaults, or false', () => {
    expect(remote({ apps: [] }).catalog).toEqual([]);
    expect(remote({ apps: false }).catalog).toEqual([]);
    expect(remote({ apps: (list) => editApps(list, { remove: ['keycast'] }) }).catalog?.map((app) => app.id)).not.toContain('keycast');
  });

  it('marks the app found in the page, from its declared global', async () => {
    const session = createSigport({ adapters: [extension()], storage: null, scope: { nostr: {}, alby: {} } as unknown as PageScope });
    await session.detect();
    expect(session.getState().installed.extension).toEqual(['alby']);
  });

  it('with apps: false and no extension installed, the row has no drill-in', async () => {
    const session = createSigport({ adapters: [extension({ apps: false })], storage: null, scope: {} as PageScope });
    await session.detect();
    const rows = describeRows(session, session.getState());
    const row = [...rows.shown, ...rows.others].find((entry) => entry.id === 'extension')!;
    expect(row.side?.kind).not.toBe('catalog');
    expect(row.opens).not.toBe('catalog');
  });

  it('splits at the limit, never hiding an installed app, and keeps the adapter’s words', async () => {
    const session = createSigport({ adapters: [extension({ appsLimit: 3, appsMore: 'More extensions ({count})' })], storage: null, scope: { nostr: {}, alby: {} } as unknown as PageScope });
    await session.detect();
    const rows = describeCatalog(session, 'extension', session.getState());
    expect(rows.shown.map((app) => app.id)).toEqual(['alby', 'nos2x', 'nos2x-fox']);
    expect(rows.hidden).toHaveLength(extensions.length - 3);
    expect(rows.more).toBe('More extensions ({count})');
    expect(describeCatalog(session, 'extension', session.getState(), { expanded: true }).hidden).toHaveLength(0);
    expect(describeCatalog(session, 'extension', session.getState(), { limit: 0 }).shown.map((app) => app.id)).toEqual(['alby']);
  });
});
