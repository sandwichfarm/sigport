/**
 * Motion for the sign-in panel. Every animation here can be:
 *
 * - turned off: `motion="none"` (or the system's reduced-motion setting, under the default `motion="auto"`);
 * - retimed: the `--sigport-*-duration` and `--sigport-*-ease` tokens;
 * - replaced: the `animations` property (one function per kind, or `false`), or the
 *   cancelable `sigport-transition` event.
 *
 * Nothing else in the elements calls `element.animate()`: `test/policy.test.ts` holds that line.
 */

/** `motion`: `auto` follows the system's reduced-motion setting, `none` never animates, `full` always does. */
export type Motion = 'auto' | 'none' | 'full';

/**
 * The kinds of transition:
 *
 * - `slide`: the panel slides between the list and an adapter's screen.
 * - `resize`: the card's height follows its content (the slide's height change too, with `cause: 'slide'`).
 * - `swap`: the content of a pane is replaced in place (the relays editor, signing in or out).
 * - `dialog`: `<sigport-button>`'s dialog opens or closes.
 */
export type TransitionKind = 'slide' | 'resize' | 'swap' | 'dialog';

/** What a transition animator is given. */
export interface TransitionContext {
  readonly kind: TransitionKind;
  /** `forward` (deeper in), `back` (out), or for a dialog `open` / `close`. */
  readonly direction: 'forward' | 'back' | 'open' | 'close';
  /** The element to animate: the track for `slide`, the viewport for `resize`, the pane for `swap`, the dialog for `dialog`. */
  readonly element: HTMLElement;
  /** For `slide`: the pane that leaves and the pane that arrives. */
  readonly panes?: { readonly from: HTMLElement; readonly to: HTMLElement };
  /** For `resize`: the height now and the height to reach, in px. */
  readonly from?: number;
  readonly to?: number;
  /** For `resize`: what changed the height. */
  readonly cause?: 'slide' | 'content';
  /** For `slide`: the track's transform now (mid-slide when the person turned back), and the one to reach. */
  readonly transform?: { readonly from: string; readonly to: string };
  /** The token values for this kind, in ms and as a CSS easing. */
  readonly duration: number;
  readonly easing: string;
}

/**
 * Animate one transition. Return the `Animation`(s) or a promise: the panel waits for
 * them before it tidies up (hides the pane that left, moves focus). Return nothing
 * for an instant change. The panel has already put the element in its end state, so
 * an animator only has to animate *from* somewhere.
 */
export type Animator = (context: TransitionContext) => Animation | readonly Animation[] | Promise<unknown> | void;

/** `animations`: replace (a function) or turn off (`false`) each kind. Kinds left out use the built-in one. */
export type Animations = Partial<Record<TransitionKind, Animator | false>>;

/** Detail of the cancelable `sigport-transition` event. Call `preventDefault()` to skip the built-in animation. */
export interface TransitionDetail extends TransitionContext {
  /** Make the panel wait for your own animation before it tidies up. */
  waitUntil(promise: Promise<unknown>): void;
}

/** The token for each kind, and the value it falls back to. */
const TOKENS: Record<TransitionKind, { readonly duration: string; readonly ease: string }> = {
  slide: { duration: '--sigport-slide-duration', ease: '--sigport-slide-ease' },
  resize: { duration: '--sigport-resize-duration', ease: '--sigport-resize-ease' },
  swap: { duration: '--sigport-swap-duration', ease: '--sigport-swap-ease' },
  dialog: { duration: '--sigport-dialog-duration', ease: '--sigport-dialog-ease' },
};

/** `340ms`, `0.2s` → ms. Anything else → undefined. */
export function parseDuration(value: string): number | undefined {
  const match = /^\s*(-?[\d.]+)\s*(ms|s)\s*$/i.exec(value);
  if (!match) return undefined;
  const number = Number(match[1]) * (match[2]!.toLowerCase() === 's' ? 1000 : 1);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

/**
 * Read a kind's duration and easing from the host's tokens. A kind without its own
 * duration token takes `--sigport-duration` times its share, so one token speeds up,
 * slows down or (at `0ms`) stops every animation.
 */
export function timing(host: HTMLElement, kind: TransitionKind): { duration: number; easing: string } {
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(host) : undefined;
  const read = (name: string) => style?.getPropertyValue(name).trim() ?? '';
  const base = parseDuration(read('--sigport-duration'));
  const duration = parseDuration(read(TOKENS[kind].duration)) ?? (base === undefined ? 0 : base * SHARE[kind]);
  const easing = read(TOKENS[kind].ease) || read('--sigport-ease') || 'ease';
  return { duration, easing };
}

/** Each kind's share of `--sigport-duration`: fades are quicker than moves. */
const SHARE: Record<TransitionKind, number> = { slide: 1, resize: 1, swap: 0.6, dialog: 0.6 };

/** Whether a host with this `motion` setting animates now. */
export function moves(motion: Motion | undefined): boolean {
  if (motion === 'none') return false;
  if (motion === 'full') return true;
  return !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/** The built-in animations. Each one only animates *from* somewhere: the element is already in its end state. */
export const builtInAnimations: Record<TransitionKind, Animator> = {
  slide: ({ element, transform, duration, easing }) =>
    transform ? element.animate([{ transform: transform.from }, { transform: transform.to }], { duration, easing }) : undefined,
  resize: ({ element, from, to, duration, easing }) =>
    from === undefined || to === undefined ? undefined : element.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration, easing }),
  swap: ({ element, direction, duration, easing }) =>
    element.animate([{ opacity: 0, transform: `translateX(${direction === 'back' ? -12 : 12}px)` }, { opacity: 1, transform: 'none' }], { duration, easing }),
  dialog: ({ element, direction, duration, easing }) => {
    const frames = [
      { opacity: 0, transform: 'translateY(8px) scale(0.98)' },
      { opacity: 1, transform: 'none' },
    ];
    const options: KeyframeAnimationOptions = { duration, easing, fill: 'forwards' };
    const keyframes = direction === 'close' ? [...frames].reverse() : frames;
    const backdrop = direction === 'close' ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }];
    return [element.animate(keyframes, options), element.animate(backdrop, { ...options, pseudoElement: '::backdrop' })];
  },
};

/**
 * Run one transition on `host`: the `sigport-transition` event first (cancelable), then the
 * page's animator for the kind, or the built-in one. Resolves when it is done; at once when
 * motion is off, the kind is turned off, or the host cannot animate (no Web Animations, not rendered).
 */
export function runTransition(
  host: HTMLElement & { motion?: Motion; animations?: Animations },
  kind: TransitionKind,
  context: Omit<TransitionContext, 'kind' | 'duration' | 'easing'>,
): Promise<void> {
  // Off, or nothing on screen to see it (a closed dialog): change at once.
  if (!moves(host.motion) || host.checkVisibility?.() === false) return Promise.resolve();
  const chosen = host.animations?.[kind];
  if (chosen === false) return Promise.resolve();
  const full: TransitionContext = { kind, ...timing(host, kind), ...context };
  const waits: Promise<unknown>[] = [];
  const event = new CustomEvent<TransitionDetail>('sigport-transition', {
    detail: { ...full, waitUntil: (promise) => void waits.push(promise) },
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  host.dispatchEvent(event);
  if (!event.defaultPrevented) {
    const animator = chosen ?? builtInAnimations[kind];
    // The built-in ones need Web Animations and a duration; a page's own animator decides for itself.
    const able = chosen || (typeof full.element.animate === 'function' && full.duration > 0);
    if (able) {
      try {
        const result = animator(full);
        if (result) for (const item of Array.isArray(result) ? result : [result]) if (item) waits.push('finished' in item ? item.finished : item);
      } catch (error) {
        // A broken animator must not leave the panel half way.
        console.error(error);
      }
    }
  }
  return Promise.allSettled(waits).then(() => undefined);
}
