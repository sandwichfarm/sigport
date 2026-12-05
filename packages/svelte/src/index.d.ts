import type { Sigport, SigportState } from '@sigport/core';
import type { IAccount } from 'applesauce-accounts';
import type { Animations, Motion } from '@sigport/elements';
import type { Component } from 'svelte';

export interface Readable<T> {
  subscribe(run: (value: T) => void): () => void;
}

/** The session's state as a Svelte store. Build any UI from `$state`. */
export function sigportStore(sigport: Sigport): Readable<SigportState>;

export interface SignInProps {
  sigport?: Sigport;
  theme?: 'light' | 'dark' | 'auto';
  include?: string;
  exclude?: string;
  appName?: string;
  snapId?: string;
  hideApps?: boolean | string | string[];
  hideChevrons?: boolean;
  sides?: 'all' | 'disabled' | 'none';
  pasteFirst?: boolean;
  appsLimit?: number | 'auto' | 'none';
  appsMore?: string;
  manualPairing?: boolean;
  /** A shorter layout for tight spaces. */
  compact?: boolean;
  /** How long each pairing relay gets to answer, in ms. */
  relayTimeout?: number;
  /** Suggest relays from relay monitors (NIP-66) when a relay is typed. */
  suggestRelays?: boolean;
  relayMonitors?: string | string[];
  monitorPubkeys?: string | string[];
  monitorMaxAge?: string;
  relays?: string | string[];
  namespace?: string;
  hideFooter?: boolean;
  /** `'auto'` (the default) animates unless the system asks for reduced motion; `'none'` never; `'full'` always. */
  motion?: Motion;
  /** Replace (a function) or turn off (`false`) each kind of animation. */
  animations?: Animations;
  strings?: Record<string, string>;
  bare?: boolean;
  onsignin?: (account: IAccount) => void;
  onsignout?: () => void;
}

/** The built-in sign-in panel. */
export const SignIn: Component<SignInProps>;
/** A button that opens the panel in a dialog. */
export const SignInButton: Component<SignInProps>;
