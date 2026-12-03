import { createSigport, type PageScope } from '@sigport/core';
import { all } from '@sigport/core/all';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/define.js';
import type { SigportButton } from '../src/button.js';
import { SigportSignIn } from '../src/signin.js';

const original = SigportSignIn.createDefault;
afterEach(() => {
  SigportSignIn.createDefault = original;
  document.body.innerHTML = '';
});

const shared = () => createSigport({ adapters: all(), storage: null, scope: {} as PageScope });

describe('sessions given to the elements', () => {
  it('a session assigned right after the element is added is used, and no default is made', async () => {
    const spy = vi.fn(original!);
    SigportSignIn.createDefault = spy;
    const element = document.createElement('sigport-signin') as SigportSignIn;
    document.body.append(element);
    const session = shared();
    element.sigport = session;
    await element.updateComplete;
    expect(spy).not.toHaveBeenCalled();
    expect(element.sigport).toBe(session);
  });

  it('removing the panel never destroys a session it was given', async () => {
    const session = shared();
    const destroy = vi.spyOn(session, 'destroy');
    const element = document.createElement('sigport-signin') as SigportSignIn;
    element.sigport = session;
    document.body.append(element);
    await element.updateComplete;
    element.remove();
    expect(destroy).not.toHaveBeenCalled();
  });

  it('a panel with no session makes its own, and destroys it when removed', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    document.body.append(element);
    await element.updateComplete;
    const own = element.sigport!;
    expect(own).toBeDefined();
    const destroy = vi.spyOn(own, 'destroy');
    element.remove();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('a session assigned later replaces and destroys the panel’s own', async () => {
    const element = document.createElement('sigport-signin') as SigportSignIn;
    document.body.append(element);
    await element.updateComplete;
    const destroy = vi.spyOn(element.sigport!, 'destroy');
    const session = shared();
    element.sigport = session;
    await element.updateComplete;
    expect(destroy).toHaveBeenCalledOnce();
    expect(element.sigport).toBe(session);
  });

  it('the button follows the session it is given', async () => {
    const spy = vi.fn(original!);
    SigportSignIn.createDefault = spy;
    const button = document.createElement('sigport-button') as SigportButton;
    document.body.append(button);
    const session = shared();
    button.sigport = session;
    await button.updateComplete;
    expect(spy).not.toHaveBeenCalled();
    const destroy = vi.spyOn(session, 'destroy');
    button.remove();
    expect(destroy).not.toHaveBeenCalled();
  });
});
