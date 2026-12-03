import { createSigport, type PageScope } from '@sigport/core';
import { guest } from '@sigport/core/adapters/guest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { SigportSignIn } from '@sigport/elements';
import { SignIn, SigportProvider, useSigport } from '../src/index.js';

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

  it('unmounting <SignIn> leaves the shared session alive, and no default session is made', async () => {
    await import('@sigport/elements/define');
    const made: unknown[] = [];
    const original = SigportSignIn.createDefault!;
    SigportSignIn.createDefault = (element) => (made.push(element), original(element));
    const sigport = createSigport({ adapters: [guest()], storage: null, scope: {} as PageScope });
    let destroyed = false;
    const destroy = sigport.destroy;
    sigport.destroy = () => ((destroyed = true), destroy());
    function Who() {
      const state = useSigport();
      return createElement('p', null, state.active ? 'in' : 'out');
    }
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const tree = (withPanel: boolean) => createElement(SigportProvider, { sigport, children: [createElement(Who, { key: 'w' }), withPanel ? createElement(SignIn, { key: 's' }) : null] });
    await act(async () => root.render(tree(true)));
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    await act(async () => root.render(tree(false)));
    expect(destroyed).toBe(false);
    await act(async () => sigport.choose('guest'));
    expect(host.querySelector('p')!.textContent).toBe('in');
    expect(made).toHaveLength(0);
    SigportSignIn.createDefault = original;
    root.unmount();
  });

  it('with the elements already loaded, a fresh <SignIn> under a provider never makes a default session', async () => {
    await import('@sigport/elements/define');
    const made: unknown[] = [];
    const original = SigportSignIn.createDefault!;
    SigportSignIn.createDefault = (element) => (made.push(element), original(element));
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false;
    const sigport = createSigport({ adapters: [guest()], storage: null, scope: {} as PageScope });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    root.render(createElement(SigportProvider, { sigport, children: createElement(SignIn) }));
    await new Promise((r) => setTimeout(r, 50));
    expect(host.querySelector('sigport-signin')).not.toBeNull();
    expect(made).toHaveLength(0);
    root.unmount();
    SigportSignIn.createDefault = original;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  });
});
