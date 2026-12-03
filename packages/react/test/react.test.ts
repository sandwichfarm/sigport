import { createSigport, type PageScope } from '@sigport/core';
import { guest } from '@sigport/core/adapters/guest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { SignIn, useSigport } from '../src/index.js';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('@sigport/react', () => {
  it('re-renders from useSigport and mounts the panel', async () => {
    const sigport = createSigport({ adapters: [guest()], storage: null, scope: {} as PageScope });
    const seen: (string | null)[] = [];
    function Who() {
      const state = useSigport(sigport);
      seen.push(state.active?.type ?? null);
      return createElement('p', null, state.active ? 'in' : 'out');
    }
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement('div', null, createElement(Who), createElement(SignIn, { sigport }))));
    expect(host.querySelector('p')!.textContent).toBe('out');
    expect(host.querySelector('sigport-signin')).not.toBeNull();
    await act(async () => sigport.choose('guest'));
    expect(host.querySelector('p')!.textContent).toBe('in');
    expect(seen.at(-1)).toBe('throwaway');
    root.unmount();
  });
});
