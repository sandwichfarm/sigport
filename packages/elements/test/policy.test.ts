// The configurability policy, as tests. Every design decision in the elements must stay in the
// implementer's hands: see CONTRIBUTING.md. Each check here fails with the thing to fix.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SigportButton } from '../src/button.js';
import { SigportSignIn } from '../src/signin.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const source = (name: string) => read(`packages/elements/src/${name}`);
const sources = readdirSync(join(root, 'packages/elements/src')).filter((name) => name.endsWith('.ts'));
const docs = (dir: string): string =>
  readdirSync(join(root, dir), { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? (entry.name === 'node_modules' || entry.name.startsWith('.') ? '' : docs(`${dir}/${entry.name}`)) : entry.name.endsWith('.md') ? read(`${dir}/${entry.name}`) : ''))
    .join('\n');
const allDocs = docs('docs');
const customize = read('docs/guide/customize.md');

type Declared = Record<string, { attribute?: string | boolean; state?: boolean }>;
/** The public settings of an element: `[property, attribute or null]`. */
function settings(element: { properties: Declared }): [string, string | null][] {
  return Object.entries(element.properties)
    .filter(([, options]) => !options.state)
    .map(([name, options]) => [name, options.attribute === false ? null : typeof options.attribute === 'string' ? options.attribute : name.toLowerCase()]);
}
const panel = settings(SigportSignIn as unknown as { properties: Declared });
const button = settings(SigportButton as unknown as { properties: Declared });

describe('policy: every setting reaches every way of using the panel', () => {
  // Settings a wrapper or the button may leave out, and why. Add to this only with a reason a reviewer accepts.
  const exempt: Record<string, string> = {
    sigport: 'the wrappers take the session from their own context or prop, under the same name',
  };

  const wrappers: Record<string, string> = {
    react: read('packages/react/src/index.ts'),
    vue: read('packages/vue/src/index.ts'),
    solid: read('packages/solid/src/index.ts'),
    'svelte SignIn': read('packages/svelte/src/SignIn.svelte'),
    'svelte SignInButton': read('packages/svelte/src/SignInButton.svelte'),
    'svelte types': read('packages/svelte/src/index.d.ts'),
  };

  for (const [wrapper, text] of Object.entries(wrappers)) {
    it(`the ${wrapper} wrapper passes every setting of <sigport-signin>`, () => {
      const missing = panel
        .filter(([name]) => !exempt[name])
        .filter(([name, attribute]) => {
          // The prop by its camelCase name, and the attribute it sets (types files only need the prop).
          // Whole names only: `relays` is not `suggest-relays`.
          const word = (value: string) => `(?<![\\w-])${value}(?![\\w-])`;
          const prop = new RegExp(word(name)).test(text);
          const attr =
            attribute === null ||
            wrapper === 'svelte types' ||
            text.includes(`'${attribute}'`) ||
            new RegExp(`${word(attribute)}(=|:)`).test(text) ||
            text.includes(`{${name}}`);
          return !(prop && attr);
        })
        .map(([name, attribute]) => (attribute ? `${name} (${attribute})` : name));
      expect(missing, `add these to the ${wrapper} wrapper`).toEqual([]);
    });
  }

  it('<sigport-button> takes every setting of <sigport-signin> and hands it to the panel', () => {
    const notForTheButton: Record<string, string> = {
      bare: 'the dialog is the card; a bare panel in a dialog has no edge',
    };
    const names = new Set(button.map(([name]) => name));
    const missing = panel.filter(([name]) => !names.has(name) && !notForTheButton[name]).map(([name]) => name);
    expect(missing, 'add these to SigportButton').toEqual([]);
    // And it passes them on: each is used in the panel's template.
    const template = source('button.ts').slice(source('button.ts').indexOf('<sigport-signin'));
    const dropped = button
      .filter(([name]) => !['sigport', 'strings', 'theme', 'include', 'exclude', 'appName', 'snapId', 'relays', 'namespace', 'relayTimeout', 'suggestRelays', 'relayMonitors', 'monitorPubkeys', 'monitorMaxAge', 'manualPairing'].includes(name))
      // Those go to the session the button makes (createDefault reads them off the button), not to the panel.
      .filter(([name]) => !template.includes(`this.${name}}`))
      .map(([name]) => name);
    expect(dropped, 'pass these from SigportButton to its <sigport-signin>').toEqual([]);
  });

  it('every attribute is documented', () => {
    const undocumented = [...panel, ...button].filter(([name, attribute]) => !allDocs.includes(attribute ?? name) && !exempt[name]).map(([name, attribute]) => attribute ?? name);
    expect([...new Set(undocumented)], 'document these in docs/').toEqual([]);
  });
});

describe('policy: every look and every motion is a token, a part or a setting', () => {
  const styles = source('styles.ts');

  it('styles use no literal durations: each is a --sigport-* token', () => {
    const literals = styles
      .split('\n')
      .filter((line) => !/^\s*--sigport-[\w-]+:/.test(line) && !line.trim().startsWith('/*'))
      .filter((line) => /(?<![\w-])\d*\.?\d+m?s\b/.test(line.replace(/var\([^)]*\)/g, '')));
    expect(literals, 'move these durations into tokens on :host').toEqual([]);
  });

  it('every transition and animation in the styles takes its timing from a token', () => {
    const declarations = styles.match(/\b(transition|animation):[^;]+;/g) ?? [];
    const fixed = declarations.filter((rule) => !/:\s*none\b/.test(rule) && !/var\(--sigport-[\w-]+-duration\)/.test(rule));
    expect(fixed).toEqual([]);
  });

  it('only motion.ts animates, so motion="none", the tokens and `animations` reach every animation', () => {
    const offenders = sources.filter((name) => name !== 'motion.ts' && /\.animate\(/.test(source(name)));
    expect(offenders).toEqual([]);
  });

  it('nothing scrolls smoothly or waits on a timer unless motion allows it', () => {
    const smooth = sources.filter((name) => /behavior:\s*'smooth'(?!\s*:)/.test(source(name)));
    expect(smooth, "use behavior: moves(this.motion) ? 'smooth' : 'auto'").toEqual([]);
    // Timers that stand in for an animation's end break when its timing changes. Allowed, with the reason:
    const timers: Record<string, string> = {
      'signin.ts:openTimer': 'how long to wait before saying the signer app did not open; not an animation',
    };
    const found = sources.flatMap((name) => [...source(name).matchAll(/this\.(\w+)\s*=\s*setTimeout\(/g)].map((match) => `${name}:${match[1]}`));
    const bare = sources.filter((name) => /(?<!this\.\w+\s*=\s*)\bsetTimeout\(/.test(source(name).replace(/this\.\w+\s*=\s*setTimeout\(/g, '')));
    expect(found.filter((timer) => !timers[timer]), 'a timer that waits for an animation: await runTransition() instead').toEqual([]);
    expect(bare).toEqual([]);
  });

  it('every --sigport-* token is documented', () => {
    const tokens = new Set([...sources.flatMap((name) => [...source(name).matchAll(/--sigport-[a-z-]+/g)].map((match) => match[0]))]);
    // Per-kind motion tokens are documented by pattern.
    const byPattern = (token: string) => /^--sigport-(slide|resize|swap|dialog)-(duration|ease)$/.test(token) && customize.includes('--sigport-{slide,resize,swap,dialog}-{duration,ease}');
    const undocumented = [...tokens].filter((token) => !customize.includes(`\`${token}\``) && !byPattern(token));
    expect(undocumented, 'add these to the tokens table in docs/guide/customize.md').toEqual([]);
  });

  it('every part is documented', () => {
    const parts = new Set(
      sources.flatMap((name) =>
        [...source(name).matchAll(/part="([^"$]+)/g)].flatMap((match) => match[1]!.split(/\s+/)).filter((part) => part && !part.endsWith('-')),
      ),
    );
    const undocumented = [...parts].filter((part) => !customize.includes(`\`${part}\``));
    expect(undocumented, 'add these to the parts in docs/guide/customize.md').toEqual([]);
  });

  it('every event is documented', () => {
    const events = new Set(sources.flatMap((name) => [...source(name).matchAll(/new CustomEvent(?:<[^>]+>)?\('([\w-]+)'/g)].map((match) => match[1]!)));
    const undocumented = [...events].filter((event) => !allDocs.includes(`\`${event}\``));
    expect(undocumented).toEqual([]);
  });
});
