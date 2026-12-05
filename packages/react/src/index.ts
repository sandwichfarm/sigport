import { createSigport, type Sigport, type SigportOptions, type SigportState } from '@sigport/core';
import type { Animations, Motion, SignInDetail, SigportSignIn, Strings } from '@sigport/elements';
import type { IAccount } from 'applesauce-accounts';
import { createContext, createElement, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';

const SigportContext = createContext<Sigport | null>(null);

/**
 * Share one session with every component below.
 *
 * @example
 * ```tsx
 * <SigportProvider sigport={sigport}><App /></SigportProvider>
 * ```
 */
export function SigportProvider(props: { readonly sigport: Sigport; readonly children?: ReactNode }): ReactElement {
  return createElement(SigportContext.Provider, { value: props.sigport }, props.children);
}

/** The session from the nearest `<SigportProvider>`. */
export function useSigportContext(): Sigport {
  const sigport = useContext(SigportContext);
  if (!sigport) throw new Error('useSigportContext needs a <SigportProvider> above it.');
  return sigport;
}

/**
 * Make a session once for the life of the component, and detect on mount.
 *
 * @example
 * ```tsx
 * const sigport = useCreateSigport({ adapters: all() });
 * ```
 */
export function useCreateSigport(options: SigportOptions): Sigport {
  const [sigport] = useState(() => createSigport(options));
  useEffect(() => {
    void sigport.detect();
  }, [sigport]);
  return sigport;
}

/**
 * The session's state, re-rendering on every change. Build any UI from it.
 *
 * @param sigport - The session; the provider's when omitted.
 * @example
 * ```tsx
 * const state = useSigport(sigport);
 * return state.active ? <p>Hi {state.active.pubkey}</p> : <MyOwnPicker />;
 * ```
 */
export function useSigport(sigport?: Sigport): SigportState {
  const fromContext = useContext(SigportContext);
  const session = sigport ?? fromContext;
  if (!session) throw new Error('useSigport needs a session, or a <SigportProvider> above it.');
  return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}

/** The signed-in account, or `null`. */
export function useActiveAccount(sigport?: Sigport): IAccount | null {
  return useSigport(sigport).active;
}

/** What `<SignIn>` and `<SignInButton>` take. */
export interface SignInProps {
  /** The session; the provider's when omitted, else one made from the attributes below. */
  readonly sigport?: Sigport;
  readonly onSignIn?: (account: IAccount) => void;
  readonly onSignOut?: () => void;
  readonly theme?: 'light' | 'dark' | 'auto';
  readonly include?: string;
  readonly exclude?: string;
  readonly appName?: string;
  readonly snapId?: string;
  /** Hide the lists of extensions and signer apps: all (`true`) or only these adapters' (`'extension'`, `['extension', 'remote']`). */
  readonly hideApps?: boolean | string | readonly string[];
  /** Draw no chevron on rows that open another view. */
  readonly hideChevrons?: boolean;
  /** Which rows get the square on their right: `'all'` (the default), `'disabled'` or `'none'`. */
  readonly sides?: 'all' | 'disabled' | 'none';
  /** Put the remote signer's paste field before its pairing code. */
  readonly pasteFirst?: boolean;
  /** How many apps to list before `Show more`: a number, `'auto'` (fit the window, the default) or `'none'`. */
  readonly appsLimit?: number | 'auto' | 'none';
  /** The words on the `Show more` button. `{count}` is the number hidden. */
  readonly appsMore?: string;
  /** Wait for a click before showing the remote signer's pairing code. */
  readonly manualPairing?: boolean;
  /** A shorter layout for tight spaces. */
  readonly compact?: boolean;
  /** How long each pairing relay gets to answer, in ms. */
  readonly relayTimeout?: number;
  /** Suggest relays from relay monitors (NIP-66) when a relay is typed. */
  readonly suggestRelays?: boolean;
  /** Relays that carry monitor reports. */
  readonly relayMonitors?: string | readonly string[];
  /** Only trust these monitor pubkeys (hex). */
  readonly monitorPubkeys?: string | readonly string[];
  /** Ignore monitor reports older than this, such as `12h`. */
  readonly monitorMaxAge?: string;
  /** Pairing relays, comma separated or a list. */
  readonly relays?: string | readonly string[];
  /** Storage key prefix. */
  readonly namespace?: string;
  /** Hide the `Secured by sigport` line. */
  readonly hideFooter?: boolean;
  /** `'auto'` (the default) animates unless the system asks for reduced motion; `'none'` never; `'full'` always. */
  readonly motion?: Motion;
  /** Replace (a function) or turn off (`false`) each kind of animation: `slide`, `resize`, `swap`, `dialog`. */
  readonly animations?: Animations;
  readonly strings?: Partial<Strings>;
  readonly bare?: boolean;
  readonly className?: string;
}

const joined = (value: string | readonly string[]): string => (typeof value === 'string' ? value : value.join(','));

function useElement(tag: 'sigport-signin' | 'sigport-button', props: SignInProps): ReactElement {
  const ref = useRef<SigportSignIn | null>(null);
  const fromContext = useContext(SigportContext);
  const sigport = props.sigport ?? fromContext ?? undefined;
  const { onSignIn, onSignOut } = props;
  useEffect(() => {
    // Registering is deferred to the browser, so server rendering never touches customElements.
    void import('@sigport/elements/define');
  }, []);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (sigport) element.sigport = sigport;
    if (props.strings) element.strings = props.strings;
    element.animations = props.animations;
  }, [sigport, props.strings, props.animations]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const signIn = (event: Event) => onSignIn?.((event as CustomEvent<SignInDetail>).detail.account);
    const signOut = () => onSignOut?.();
    element.addEventListener('sigport-signin', signIn);
    element.addEventListener('sigport-signout', signOut);
    return () => {
      element.removeEventListener('sigport-signin', signIn);
      element.removeEventListener('sigport-signout', signOut);
    };
  }, [onSignIn, onSignOut]);
  return createElement(tag, {
    ref,
    theme: props.theme ?? 'auto',
    ...(props.include ? { include: props.include } : {}),
    ...(props.exclude ? { exclude: props.exclude } : {}),
    ...(props.appName ? { 'app-name': props.appName } : {}),
    ...(props.snapId ? { 'snap-id': props.snapId } : {}),
    ...(props.hideApps ? { 'hide-apps': props.hideApps === true ? '' : joined(props.hideApps as string | readonly string[]) } : {}),
    ...(props.hideChevrons ? { 'hide-chevrons': '' } : {}),
    ...(props.sides ? { sides: props.sides } : {}),
    ...(props.pasteFirst ? { 'paste-first': '' } : {}),
    ...(props.appsLimit !== undefined ? { 'apps-limit': String(props.appsLimit) } : {}),
    ...(props.appsMore ? { 'apps-more': props.appsMore } : {}),
    ...(props.manualPairing ? { 'manual-pairing': '' } : {}),
    ...(props.compact ? { compact: '' } : {}),
    ...(props.relayTimeout !== undefined ? { 'relay-timeout': String(props.relayTimeout) } : {}),
    ...(props.suggestRelays ? { 'suggest-relays': '' } : {}),
    ...(props.relayMonitors ? { 'relay-monitors': joined(props.relayMonitors) } : {}),
    ...(props.monitorPubkeys ? { 'monitor-pubkeys': joined(props.monitorPubkeys) } : {}),
    ...(props.monitorMaxAge ? { 'monitor-max-age': props.monitorMaxAge } : {}),
    ...(props.relays ? { relays: joined(props.relays) } : {}),
    ...(props.namespace ? { namespace: props.namespace } : {}),
    ...(props.hideFooter ? { 'hide-footer': '' } : {}),
    ...(props.motion ? { motion: props.motion } : {}),
    ...(props.bare ? { bare: '' } : {}),
    ...(props.className ? { class: props.className } : {}),
  });
}

/**
 * The built-in sign-in panel.
 *
 * @example
 * ```tsx
 * <SignIn exclude="metamask,onekey" appName="My app" onSignIn={(account) => setUser(account)} />
 * ```
 */
export function SignIn(props: SignInProps): ReactElement {
  return useElement('sigport-signin', props);
}

/**
 * A button that opens the panel in a dialog.
 *
 * @example
 * ```tsx
 * <SignInButton appName="My app" />
 * ```
 */
export function SignInButton(props: SignInProps): ReactElement {
  return useElement('sigport-button', props);
}

export type { Sigport, SigportOptions, SigportState };
