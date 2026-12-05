import { createSigport, type Sigport, type SigportOptions, type SigportState } from '@sigport/core';
import type { Animations, Motion, SignInDetail, SigportSignIn, Strings } from '@sigport/elements';
import type { IAccount } from 'applesauce-accounts';
import { createContext, createEffect, createSignal, onCleanup, onMount, useContext, type Accessor, type JSX } from 'solid-js';

export const SigportContext = createContext<Sigport>();

/** Make a session and detect once mounted. Pass it to `SigportContext.Provider` to share it. */
export function createSigportSession(options: SigportOptions): Sigport {
  const sigport = createSigport(options);
  onMount(() => void sigport.detect());
  return sigport;
}

/**
 * The session's state as a signal. Build any UI from it.
 *
 * @param sigport - The session; the context's when omitted.
 * @example
 * ```tsx
 * const state = useSigport(sigport);
 * return <Show when={state().active}>Signed in</Show>;
 * ```
 */
export function useSigport(sigport?: Sigport): Accessor<SigportState> {
  const session = sigport ?? useContext(SigportContext);
  if (!session) throw new Error('useSigport needs a session, or a SigportContext.Provider above it.');
  const [state, setState] = createSignal(session.getState(), { equals: false });
  onCleanup(session.subscribe(setState));
  return state;
}

/** What `SignIn` and `SignInButton` take. */
export interface SignInProps {
  readonly sigport?: Sigport;
  readonly onSignIn?: (account: IAccount) => void;
  readonly onSignOut?: () => void;
  readonly theme?: 'light' | 'dark' | 'auto';
  readonly include?: string;
  readonly exclude?: string;
  readonly appName?: string;
  readonly snapId?: string;
  readonly hideApps?: boolean | string | readonly string[];
  readonly hideChevrons?: boolean;
  readonly sides?: 'all' | 'disabled' | 'none';
  readonly pasteFirst?: boolean;
  readonly appsLimit?: number | 'auto' | 'none';
  readonly appsMore?: string;
  readonly manualPairing?: boolean;
  readonly compact?: boolean;
  readonly relayTimeout?: number;
  readonly suggestRelays?: boolean;
  readonly relayMonitors?: string | readonly string[];
  readonly monitorPubkeys?: string | readonly string[];
  readonly monitorMaxAge?: string;
  readonly relays?: string | readonly string[];
  readonly namespace?: string;
  readonly hideFooter?: boolean;
  readonly motion?: Motion;
  readonly animations?: Animations;
  readonly strings?: Partial<Strings>;
  readonly bare?: boolean;
}

const joined = (value: string | readonly string[] | undefined): string | undefined => (value === undefined || typeof value === 'string' ? value : value.join(','));

function wrapper(tag: 'sigport-signin' | 'sigport-button') {
  return (props: SignInProps): JSX.Element => {
    const provided = useContext(SigportContext);
    const element = document.createElement(tag) as SigportSignIn;
    onMount(() => void import('@sigport/elements/define'));
    createEffect(() => {
      const sigport = props.sigport ?? provided;
      if (sigport) element.sigport = sigport;
      if (props.strings) element.strings = props.strings;
      element.animations = props.animations;
      element.setAttribute('theme', props.theme ?? 'auto');
      for (const [name, value] of [['include', props.include], ['exclude', props.exclude], ['app-name', props.appName], ['snap-id', props.snapId], ['apps-limit', props.appsLimit === undefined ? undefined : String(props.appsLimit)], ['apps-more', props.appsMore], ['relay-timeout', props.relayTimeout === undefined ? undefined : String(props.relayTimeout)], ['relay-monitors', joined(props.relayMonitors)], ['monitor-pubkeys', joined(props.monitorPubkeys)], ['monitor-max-age', props.monitorMaxAge], ['hide-apps', typeof props.hideApps === 'boolean' ? undefined : joined(props.hideApps)], ['sides', props.sides], ['relays', joined(props.relays)], ['namespace', props.namespace], ['motion', props.motion]] as const) {
        if (value) element.setAttribute(name, value);
        else element.removeAttribute(name);
      }
      element.toggleAttribute('bare', Boolean(props.bare));
      if (typeof props.hideApps === 'boolean' || props.hideApps === undefined) element.toggleAttribute('hide-apps', Boolean(props.hideApps));
      element.toggleAttribute('hide-chevrons', Boolean(props.hideChevrons));
      element.toggleAttribute('paste-first', Boolean(props.pasteFirst));
      element.toggleAttribute('manual-pairing', Boolean(props.manualPairing));
      element.toggleAttribute('suggest-relays', Boolean(props.suggestRelays));
      element.toggleAttribute('compact', Boolean(props.compact));
      element.toggleAttribute('hide-footer', Boolean(props.hideFooter));
    });
    const signIn = (event: Event) => props.onSignIn?.((event as CustomEvent<SignInDetail>).detail.account);
    const signOut = () => props.onSignOut?.();
    element.addEventListener('sigport-signin', signIn);
    element.addEventListener('sigport-signout', signOut);
    onCleanup(() => {
      element.removeEventListener('sigport-signin', signIn);
      element.removeEventListener('sigport-signout', signOut);
    });
    return element;
  };
}

/** The built-in sign-in panel. */
export const SignIn = wrapper('sigport-signin');

/** A button that opens the panel in a dialog. */
export const SignInButton = wrapper('sigport-button');

export type { Sigport, SigportOptions, SigportState };
