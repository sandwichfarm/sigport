import { describe, expect, it } from 'vitest';
import { editApps, extensions, signers, type App } from '../src/index.js';

describe('@sigport/apps', () => {
  it('every app has the fields the panel needs, and ids are unique', () => {
    for (const list of [extensions, signers]) {
      const ids = list.map((app) => app.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const app of list) {
        expect(app.name && app.platforms && app.href.startsWith('https://')).toBeTruthy();
        expect(['download', 'open']).toContain(app.link);
      }
    }
  });

  it('edits a list', () => {
    const mine: App = { id: 'mine', name: 'Mine', platforms: 'Chrome', href: 'https://example.com', link: 'download' };
    const edited = editApps(extensions, { remove: ['flamingo'], add: [mine] });
    expect(edited.map((app) => app.id)).not.toContain('flamingo');
    expect(edited.at(-1)).toBe(mine);
    expect(editApps(signers, { only: ['primal', 'amber'] }).map((app) => app.id)).toEqual(['primal', 'amber']);
  });
});
