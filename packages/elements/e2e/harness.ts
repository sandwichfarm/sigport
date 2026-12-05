// Bundles the fixture page, serves it, and samples the panel on every animation frame,
// so a test can say what must hold frame by frame: no jumps, no snaps, nothing after the end.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit, type Browser, type Page } from 'playwright';
import { build } from 'tsup';
import { expect } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

export interface Harness {
  readonly browser: Browser;
  readonly url: string;
  close(): Promise<void>;
}

export async function start(): Promise<Harness> {
  const out = mkdtempSync(join(tmpdir(), 'sigport-e2e-'));
  await build({
    entry: { fixture: join(here, 'fixture.ts') },
    outDir: out,
    format: ['esm'],
    platform: 'browser',
    target: 'es2022',
    noExternal: [/.*/],
    splitting: false,
    dts: false,
    silent: true,
    config: false,
  });
  const files: Record<string, [string, string]> = {
    '/': [readFileSync(join(here, 'fixture.html'), 'utf8'), 'text/html'],
    '/fixture.js': [readFileSync(join(out, 'fixture.js'), 'utf8'), 'text/javascript'],
  };
  const server: Server = createServer((request, response) => {
    const file = files[request.url ?? '/'];
    if (!file) return void response.writeHead(404).end();
    response.writeHead(200, { 'content-type': file[1] }).end(file[0]);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  // Chromium by default; BROWSER=firefox or BROWSER=webkit to run the same checks there.
  const browser = await ({ chromium, firefox, webkit }[process.env.BROWSER ?? 'chromium'] ?? chromium).launch();
  return {
    browser,
    url: `http://127.0.0.1:${port}/`,
    async close() {
      await browser.close();
      server.close();
      rmSync(out, { recursive: true, force: true });
    },
  };
}

export interface MountOptions {
  readonly tag?: 'sigport-signin' | 'sigport-button';
  readonly attributes?: Record<string, string>;
  /** Inline style on the element: tokens such as `--sigport-duration: 900ms`. */
  readonly style?: string;
  /** How long the fake relay check and pairing take, in ms. */
  readonly delays?: { readonly probe?: number; readonly pairing?: number };
}

export async function open(harness: Harness, viewport = { width: 900, height: 900 }, media?: Parameters<Page['emulateMedia']>[0]): Promise<Page> {
  const page = await harness.browser.newPage({ viewport });
  if (media) await page.emulateMedia(media);
  page.on('pageerror', (error) => console.error(error));
  await page.goto(harness.url);
  await page.waitForFunction(() => 'mount' in globalThis);
  return page;
}

export async function mount(page: Page, options: MountOptions = {}): Promise<void> {
  await page.evaluate((options) => (globalThis as unknown as { mount(options: unknown): Promise<unknown> }).mount(options).then(() => undefined), options);
}

/** One animation frame of the panel. */
export interface Frame {
  readonly t: number;
  /** The card's height on screen. */
  readonly height: number;
  /** Apps listed in the adapter pane. */
  readonly apps: number;
  /** The track's horizontal offset, in px. */
  readonly x: number;
  /** Animations running in the panel (and the button's dialog). */
  readonly running: number;
  readonly scrollY: number;
  /** Which panes are hidden after a slide. */
  readonly away: string;
}

/**
 * Run `action` in the page (a function body with `root`, the panel's shadow root, and `host` in scope)
 * and sample every frame for `ms`.
 */
export async function frames(page: Page, action: string, ms = 1400): Promise<Frame[]> {
  return page.evaluate(
    ({ action, ms }) =>
      new Promise<Frame[]>((resolve) => {
        const outer = document.querySelector('#stage')!.firstElementChild as HTMLElement;
        const panel = (outer.tagName === 'SIGPORT-BUTTON' ? outer.shadowRoot!.querySelector('sigport-signin') : outer) as HTMLElement;
        const root = panel.shadowRoot!;
        // The pulsing status dot never ends; it is not a transition.
        const finite = (animation: Animation) => animation.effect?.getTiming().iterations !== Infinity;
        const read = (t: number): Frame => {
          const card = root.querySelector('.card')!;
          const track = root.querySelector<HTMLElement>('.track');
          const transform = track ? getComputedStyle(track).transform : 'none';
          const x = transform === 'none' ? 0 : Number(transform.split(',')[4]);
          return {
            t: Math.round(t),
            // Layout height: a transform on the way in (the dialog's scale) is not a change of height.
            height: (card as HTMLElement).offsetHeight,
            apps: root.querySelectorAll('.pane.detail ul.apps > li:not(.toggle)').length,
            x: Math.round(x * 10) / 10,
            running: [...root.getAnimations(), ...(outer === panel ? [] : outer.shadowRoot!.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.tagName === 'DIALOG'))].filter(finite).length,
            scrollY: scrollY,
            away: [...root.querySelectorAll('.pane.away')].map((pane) => (pane.classList.contains('list') ? 'list' : 'detail')).join(','),
          };
        };
        const out: Frame[] = [read(0)];
        const t0 = performance.now();
        new Function('root', 'host', 'outer', action)(root, panel, outer);
        // Read each frame after it is painted: inside requestAnimationFrame the page has not yet run its
        // ResizeObservers, so layout there can be a state that never reaches the screen.
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
          const t = performance.now() - t0;
          out.push(read(t));
          if (t < ms) requestAnimationFrame(() => channel.port2.postMessage(0));
          else resolve(out);
        };
        requestAnimationFrame(() => channel.port2.postMessage(0));
      }),
    { action, ms },
  );
}

/**
 * The glitch check. From the frame before the action to the last: the card starts where it was,
 * ends where it settles, changes height in one direction in steps no bigger than `step` of the
 * whole change, never changes the number of apps listed, and holds still once animations stop.
 */
export function expectSmooth(list: readonly Frame[], { step = 0.3, label = '' } = {}): void {
  const first = list[0]!;
  const last = list.at(-1)!;
  const total = Math.abs(last.height - first.height);
  const jumps: string[] = [];
  let direction = 0;
  for (let index = 1; index < list.length; index += 1) {
    const before = list[index - 1]!;
    const frame = list[index]!;
    const delta = frame.height - before.height;
    // A snap happens within one frame. A busy machine can drop frames, and an animation then moves further
    // between two samples: allow for the time that passed, so only a real jump fails.
    const frames = Math.max(1, (frame.t - before.t) / 17);
    if (Math.abs(delta) > Math.max(3, total * step * frames)) jumps.push(`${label} height jumped ${before.height} → ${frame.height} at ${frame.t}ms (${frame.t - before.t}ms frame)`);
    if (Math.abs(delta) > 1) {
      const sign = Math.sign(delta);
      if (direction && sign !== direction) jumps.push(`${label} height turned back ${before.height} → ${frame.height} at ${frame.t}ms`);
      direction = sign;
    }
    if (frame.apps !== before.apps && before.apps && frame.apps) jumps.push(`${label} app count changed ${before.apps} → ${frame.apps} at ${frame.t}ms`);
    if (frame.scrollY !== first.scrollY) jumps.push(`${label} page scrolled to ${frame.scrollY} at ${frame.t}ms`);
  }
  // Once nothing runs, nothing may change: a late snap is a glitch too.
  const still = list.findIndex((frame, index) => index > 0 && frame.running === 0 && list.slice(index).every((later) => later.running === 0));
  expect(still, `${label} animations never stopped`).toBeGreaterThan(0);
  for (const frame of list.slice(still)) {
    if (Math.abs(frame.height - last.height) > 0.5 || Math.abs(frame.x - last.x) > 0.5 || frame.away !== last.away) jumps.push(`${label} changed after animations ended at ${frame.t}ms (${frame.height}px, x ${frame.x}, away ${frame.away})`);
  }
  expect(jumps).toEqual([]);
}

/** The panel's natural height: what the card measures with nothing pinned. */
export async function natural(page: Page): Promise<{ card: number; pinned: string }> {
  return page.evaluate(() => {
    const outer = document.querySelector('#stage')!.firstElementChild as HTMLElement;
    const panel = (outer.tagName === 'SIGPORT-BUTTON' ? outer.shadowRoot!.querySelector('sigport-signin') : outer) as HTMLElement;
    const root = panel.shadowRoot!;
    const viewport = root.querySelector<HTMLElement>('.viewport')!;
    const pinned = viewport.style.height;
    return { card: root.querySelector<HTMLElement>('.card')!.offsetHeight, pinned };
  });
}

export const click = (selector: string) => `root.querySelector(${JSON.stringify(selector)}).click()`;
