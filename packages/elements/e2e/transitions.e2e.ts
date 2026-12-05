// Frame-by-frame checks of the panel's transitions in a real browser. A jump, a late snap,
// an app list that changes length mid-slide, or a scroll fails these. See harness.ts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { click, expectSmooth, frames, mount, natural, open, start, type Harness } from './harness.js';

let harness: Harness;
beforeAll(async () => {
  harness = await start();
}, 120_000);
afterAll(() => harness?.close());

// Slow enough that a dropped frame on a busy CI machine cannot look like a jump.
const SLOW = '--sigport-duration: 900ms';
const REMOTE = click('button.row[data-adapter=remote]');
const EXTENSION = click('button.row[data-adapter=extension]');
const BACK = click('.pane.detail .back');

async function settled(page: Page): Promise<void> {
  await page.waitForTimeout(150);
  const height = await natural(page);
  expect(height.pinned, 'the viewport is unpinned once settled').toBe('');
}

describe('sliding to an adapter and back', () => {
  for (const [label, viewport, limit] of [
    ['a short window, apps fitted to it', { width: 900, height: 640 }, undefined],
    ['a tall window', { width: 900, height: 1400 }, undefined],
    ['a set app limit', { width: 900, height: 900 }, '3'],
    ['no app limit', { width: 900, height: 900 }, 'none'],
  ] as const) {
    it(`slides to the remote signer and back without a jump: ${label}`, async () => {
      const page = await open(harness, viewport);
      await mount(page, { attributes: limit ? { 'apps-limit': limit } : {}, style: SLOW });
      const list = await natural(page);

      const going = await frames(page, REMOTE);
      // The card starts at the list's height (give or take one frame of movement: a browser may paint the
      // first frame already under way), and the app list has its final length from the first frame.
      const span = Math.abs(going.at(-1)!.height - list.card);
      expect(Math.abs(going[1]!.height - list.card)).toBeLessThanOrEqual(Math.max(2, span * 0.12));
      expectSmooth(going, { label: 'in:' });
      expect(going.at(-1)!.away).toBe('list');
      await settled(page);

      const back = await frames(page, BACK);
      expectSmooth(back, { label: 'out:' });
      expect(back.at(-1)!.height).toBe(list.card);
      expect(back.at(-1)!.away).toBe('detail');
      await settled(page);
      await page.close();
    });
  }

  it('fits the apps to the window before the slide starts', async () => {
    const page = await open(harness, { width: 900, height: 640 });
    await mount(page, { style: SLOW });
    const going = await frames(page, REMOTE);
    const counts = new Set(going.slice(1).map((frame) => frame.apps));
    expect([...counts]).toHaveLength(1);
    const [count] = [...counts];
    // The full list is longer: the fit happened, and it happened before anything moved.
    const full = await page.evaluate(() => (document.querySelector('sigport-signin') as unknown as { sigport: { adapter(id: string): { catalog: unknown[] } } }).sigport.adapter('remote').catalog.length);
    expect(count).toBeLessThan(full);
    // And it is the count the panel keeps once settled: nothing trims later.
    await settled(page);
    expect(await page.evaluate(() => document.querySelector('sigport-signin')!.shadowRoot!.querySelectorAll('.pane.detail ul.apps > li:not(.toggle)').length)).toBe(count);
    await page.close();
  });

  it('slides to the extension list and back without a jump', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    expectSmooth(await frames(page, EXTENSION), { label: 'in:' });
    await settled(page);
    expectSmooth(await frames(page, BACK), { label: 'out:' });
    await page.close();
  });

  it('turns back mid-slide from where it is, and ends clean', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    const list = await natural(page);
    const run = await frames(page, `${REMOTE}; setTimeout(() => ${BACK.replace('root', 'host.shadowRoot')}, 300)`, 2000);
    // No teleport: the track moves at most a slide's worth per frame, and comes home.
    for (let index = 1; index < run.length; index += 1) expect(Math.abs(run[index]!.x - run[index - 1]!.x)).toBeLessThan(120);
    expectSmooth(run.slice(run.findIndex((frame) => frame.t >= 320)), { label: 'turned back:' });
    expect(run.at(-1)!.x).toBe(0);
    expect(run.at(-1)!.height).toBe(list.card);
    expect(run.at(-1)!.away).toBe('detail');
    await page.close();
  });

  it('moves focus into the pane that arrived without scrolling the page', async () => {
    const page = await open(harness, { width: 900, height: 500 });
    await mount(page, { style: '--sigport-duration: 200ms' });
    await page.evaluate(() => scrollTo(0, 120));
    const run = await frames(page, REMOTE, 700);
    expect(new Set(run.map((frame) => frame.scrollY))).toEqual(new Set([120]));
    const focused = await page.evaluate(() => document.querySelector('sigport-signin')!.shadowRoot!.activeElement?.className);
    expect(focused).toBe('back');
    await page.close();
  });
});

describe('a pairing code that arrives after the slide', () => {
  for (const [label, attributes, height] of [
    ['normal', {}, 1100],
    ['normal, a tight window', {}, 1000],
    ['compact', { compact: '' }, 1000],
    ['compact, a tight window', { compact: '' }, 900],
  ] as const) {
    it(`holds the card still when the code arrives late: ${label}`, async () => {
      const page = await open(harness, { width: 900, height });
      await mount(page, { attributes, style: SLOW, delays: { probe: 300, pairing: 1300 } });
      const run = await frames(page, REMOTE, 2400);
      expectSmooth(run, { label: `${label}:` });
      // The slide is done by 1100ms; the code arrives at about 1600ms. Nothing moves when it does.
      const settled = run.find((frame) => frame.t >= 1100)!;
      expect(run.at(-1)!.height).toBe(settled.height);
      expect(run.at(-1)!.apps).toBe(settled.apps);
      expect(await page.evaluate(() => Boolean(document.querySelector('sigport-signin')!.shadowRoot!.querySelector('.qr-code')))).toBe(true);
      await page.close();
    });
  }
});

describe('height changes in place', () => {
  it('follows a change of width at once, without trailing behind the window', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    const run = await frames(page, `host.style.width = '18rem'`, 500);
    expect(run.at(-1)!.height).toBeGreaterThan(run[0]!.height);
    expect(run.every((frame) => frame.running === 0)).toBe(true);
    await page.close();
  });

  it('animates the card when Show more lists the rest of the apps', async () => {
    const page = await open(harness, { width: 900, height: 640 });
    await mount(page, { style: SLOW });
    await frames(page, REMOTE);
    await settled(page);
    const run = await frames(page, click('.pane.detail ul.apps .more'));
    expect(run.at(-1)!.height).toBeGreaterThan(run[0]!.height);
    // The list grows at once (that is its content), and the card follows without a jump.
    expectSmooth(
      run.map((frame) => ({ ...frame, apps: 0 })),
      { label: 'show more:' },
    );
    await page.close();
  });

  it('animates the card when other sign-in options open and close', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    const opened = await frames(page, click('.pane.list .more'));
    expect(opened.at(-1)!.height).toBeGreaterThan(opened[0]!.height);
    expectSmooth(opened, { label: 'others open:' });
    await settled(page);
    expectSmooth(await frames(page, click('.pane.list .more')), { label: 'others close:' });
    await page.close();
  });

  it('fades between the pairing code and the relays editor, and animates the height', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    await frames(page, REMOTE);
    await page.waitForFunction(() => document.querySelector('sigport-signin')!.shadowRoot!.querySelector('.pane.detail .relay-line .chip'));
    await settled(page);
    const there = await frames(page, click('.pane.detail .relay-line .chip'));
    expectSmooth(there, { label: 'to relays:' });
    expect(there.some((frame) => frame.running > 0)).toBe(true);
    await settled(page);
    expectSmooth(await frames(page, BACK), { label: 'from relays:' });
    await page.close();
  });
});

describe('signing in and out', () => {
  it('fades in who is signed in, and back to the ways to sign in, with the height following', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    const signIn = await frames(page, `host.sigport.choose('guest')`);
    expect(signIn.some((frame) => frame.running > 0)).toBe(true);
    expect(signIn.at(-1)!.height).toBeLessThan(signIn[0]!.height);
    expectSmooth(signIn, { label: 'sign in:' });
    await settled(page);
    const signOut = await frames(page, click('.pane.list .btn.primary'));
    expectSmooth(signOut, { label: 'sign out:' });
    expect(signOut.at(-1)!.height).toBeGreaterThan(signOut[0]!.height);
    await page.close();
  });
});

describe('motion is configurable', () => {
  it('motion="none" changes at once, with nothing animating, and still moves focus', async () => {
    const page = await open(harness);
    await mount(page, { attributes: { motion: 'none' } });
    const run = await frames(page, REMOTE, 400);
    expect(run.every((frame) => frame.running === 0)).toBe(true);
    expect(run[2]!.away).toBe('list');
    await page.waitForTimeout(50);
    expect(await page.evaluate(() => document.querySelector('sigport-signin')!.shadowRoot!.activeElement?.className)).toBe('back');
    await page.close();
  });

  it('follows the system reduced-motion setting, unless motion="full"', async () => {
    const page = await open(harness, undefined, { reducedMotion: 'reduce' });
    await mount(page);
    expect((await frames(page, REMOTE, 400)).every((frame) => frame.running === 0)).toBe(true);
    await mount(page, { attributes: { motion: 'full' } });
    expect((await frames(page, REMOTE, 400)).some((frame) => frame.running > 0)).toBe(true);
    await page.close();
  });

  it('takes its timing from the tokens: --sigport-duration and per-kind overrides', async () => {
    const page = await open(harness);
    await mount(page, { style: '--sigport-duration: 0ms' });
    expect((await frames(page, REMOTE, 300)).every((frame) => frame.running === 0)).toBe(true);
    await mount(page, { style: '--sigport-slide-duration: 600ms; --sigport-resize-duration: 600ms; --sigport-slide-ease: linear' });
    const run = await frames(page, REMOTE, 900);
    const moving = run.filter((frame) => frame.x !== 0 && frame.x !== run.at(-1)!.x);
    // Linear over 600ms: about half way at 300ms.
    const middle = run.find((frame) => frame.t >= 300)!;
    expect(moving.length).toBeGreaterThan(10);
    expect(middle.x / run.at(-1)!.x).toBeGreaterThan(0.35);
    expect(middle.x / run.at(-1)!.x).toBeLessThan(0.65);
    await page.close();
  });

  it('runs a page’s own animator, with the context it needs, and waits for it', async () => {
    const page = await open(harness);
    await mount(page);
    const result = await page.evaluate(async () => {
      const panel = document.querySelector('sigport-signin') as HTMLElement & { animations: unknown };
      const seen: unknown[] = [];
      panel.animations = {
        slide: (context: { kind: string; direction: string; element: HTMLElement; transform: unknown; duration: number }) => {
          seen.push({ kind: context.kind, direction: context.direction, part: context.element.getAttribute('part'), transform: context.transform, duration: context.duration });
          return context.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
        },
        resize: false,
      };
      const root = panel.shadowRoot!;
      root.querySelector<HTMLElement>('button.row[data-adapter=remote]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
      const midway = root.querySelector('.pane.list')!.classList.contains('away');
      await new Promise((resolve) => setTimeout(resolve, 450));
      return { seen, midway, after: root.querySelector('.pane.list')!.classList.contains('away') };
    });
    expect(result.seen).toEqual([{ kind: 'slide', direction: 'forward', part: 'track', transform: { from: 'translateX(0px)', to: 'translateX(-100%)' }, duration: 340 }]);
    // The panel tidies up when the page's animation ends, not on a timer.
    expect(result.midway).toBe(false);
    expect(result.after).toBe(true);
    await page.close();
  });

  it('the animators in the docs work as written', async () => {
    const docs = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../docs/guide/customize.md'), 'utf8');
    // Every `slide: …` animator in the Motion section, run as the docs give it.
    const snippets = [...docs.matchAll(/^\s+slide: (.+),$/gm)].map((match) => match[1]!);
    expect(snippets.length).toBeGreaterThanOrEqual(2);
    for (const snippet of snippets) {
      const page = await open(harness);
      await mount(page, { style: SLOW });
      await page.evaluate((snippet) => {
        const panel = document.querySelector('sigport-signin') as HTMLElement & { animations: unknown };
        const builtInAnimations = (globalThis as unknown as { builtInAnimations: unknown }).builtInAnimations;
        panel.animations = { slide: new Function('builtInAnimations', `return ${snippet}`)(builtInAnimations) };
      }, snippet);
      const run = await frames(page, REMOTE);
      expect(run.some((frame) => frame.running > 0), snippet).toBe(true);
      expectSmooth(run, { label: snippet });
      expect(run.at(-1)!.away).toBe('list');
      await page.close();
    }
  });

  it('animations: { kind: false } turns one kind off and leaves the others', async () => {
    const page = await open(harness);
    await mount(page, { style: SLOW });
    await page.evaluate(() => ((document.querySelector('sigport-signin') as unknown as { animations: unknown }).animations = { slide: false }));
    const run = await frames(page, REMOTE);
    expect(run.every((frame) => frame.x === 0 || frame.x === run.at(-1)!.x)).toBe(true);
    expectSmooth(run, { label: 'height only:' });
    await page.close();
  });

  it('the sigport-transition event can replace the built-in animation, and hold the panel until its own is done', async () => {
    const page = await open(harness);
    await mount(page);
    const result = await page.evaluate(async () => {
      const panel = document.querySelector('sigport-signin')!;
      const kinds: string[] = [];
      panel.addEventListener('sigport-transition', (event) => {
        const detail = (event as CustomEvent<{ kind: string; waitUntil(promise: Promise<unknown>): void }>).detail;
        kinds.push(detail.kind);
        event.preventDefault();
        if (detail.kind === 'slide') detail.waitUntil(new Promise((resolve) => setTimeout(resolve, 400)));
      });
      const root = panel.shadowRoot!;
      root.querySelector<HTMLElement>('button.row[data-adapter=remote]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      const running = root.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity).length;
      await new Promise((resolve) => setTimeout(resolve, 200));
      const midway = root.querySelector('.pane.list')!.classList.contains('away');
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { kinds: [...new Set(kinds)].sort(), running, midway, after: root.querySelector('.pane.list')!.classList.contains('away') };
    });
    expect(result.kinds).toEqual(['resize', 'slide']);
    expect(result.running).toBe(0);
    expect(result.midway).toBe(false);
    expect(result.after).toBe(true);
    await page.close();
  });
});

describe('<sigport-button>', () => {
  it('fades the dialog in and out, Escape included, and the panel inside comes back to the list', async () => {
    const page = await open(harness);
    await mount(page, { tag: 'sigport-button', style: SLOW });
    const opened = await frames(page, `outer.open()`, 900);
    expect(opened.some((frame) => frame.running > 0)).toBe(true);
    expect(opened.at(-1)!.running).toBe(0);
    await frames(page, REMOTE, 1300);
    const closing = await page.evaluate(async () => {
      const outer = document.querySelector('sigport-button')!;
      const dialog = outer.shadowRoot!.querySelector('dialog')!;
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 150));
      const midway = { open: dialog.open, opacity: Number(getComputedStyle(dialog).opacity) };
      await new Promise((resolve) => setTimeout(resolve, 700));
      const panel = outer.shadowRoot!.querySelector('sigport-signin')!.shadowRoot!;
      return { midway, open: dialog.open, deep: panel.querySelector('.track')!.classList.contains('deep') };
    });
    expect(closing.midway.open).toBe(true);
    expect(closing.midway.opacity).toBeLessThan(1);
    expect(closing.open).toBe(false);
    // Closed, the panel went back to the list at once: nothing to see slide.
    expect(closing.deep).toBe(false);

    // Open again: the panel was hidden while closed, and must not grow from nothing.
    const again = await frames(page, `outer.open()`, 700);
    expect(again[1]!.height).toBeGreaterThan(200);
    expect(again[1]!.height).toBe(again.at(-1)!.height);
    await page.close();
  });
});
