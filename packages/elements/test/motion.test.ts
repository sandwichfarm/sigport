import { describe, expect, it, vi } from 'vitest';
import { parseDuration, runTransition, timing } from '../src/motion.js';

function host(style = '', extra: Record<string, unknown> = {}) {
  const element = Object.assign(document.createElement('div'), extra);
  element.setAttribute('style', style);
  document.body.append(element);
  return element as HTMLElement & { motion?: 'auto' | 'none' | 'full'; animations?: Record<string, unknown> };
}

describe('motion', () => {
  it('reads durations in ms and s', () => {
    expect(parseDuration('340ms')).toBe(340);
    expect(parseDuration(' 0.2s ')).toBe(200);
    expect(parseDuration('fast')).toBeUndefined();
    expect(parseDuration('-1ms')).toBeUndefined();
  });

  it('times each kind from its own token, or a share of --sigport-duration', () => {
    const element = host('--sigport-duration: 500ms; --sigport-slide-duration: 1s; --sigport-swap-ease: linear; --sigport-ease: ease-in');
    expect(timing(element, 'slide')).toEqual({ duration: 1000, easing: 'ease-in' });
    expect(timing(element, 'resize')).toEqual({ duration: 500, easing: 'ease-in' });
    expect(timing(element, 'swap')).toEqual({ duration: 300, easing: 'linear' });
  });

  it('calls a page’s animator with the timing, and not at all when motion is off or the kind is off', async () => {
    const slide = vi.fn(() => Promise.resolve());
    const element = host('--sigport-duration: 400ms', { motion: 'full', animations: { slide, resize: false } });
    await runTransition(element, 'slide', { direction: 'forward', element });
    expect(slide).toHaveBeenCalledWith(expect.objectContaining({ kind: 'slide', direction: 'forward', duration: 400 }));
    const events: string[] = [];
    element.addEventListener('sigport-transition', (event) => events.push((event as CustomEvent).detail.kind));
    await runTransition(element, 'resize', { direction: 'forward', element, from: 1, to: 2 });
    expect(events).toEqual([]);
    element.motion = 'none';
    await runTransition(element, 'slide', { direction: 'forward', element });
    expect(slide).toHaveBeenCalledTimes(1);
  });

  it('a broken animator does not leave the panel half way', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const element = host('', { motion: 'full', animations: { swap: () => { throw new Error('boom'); } } });
    await expect(runTransition(element, 'swap', { direction: 'forward', element })).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
