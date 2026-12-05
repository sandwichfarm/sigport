import type { Sigport, SigportState } from '@sigport/core';
import type { IAccount } from 'applesauce-accounts';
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
  appsLimit?: number;
  appsMore?: string;
  manualPairing?: boolean;
  strings?: Record<string, string>;
  bare?: boolean;
  onsignin?: (account: IAccount) => void;
  onsignout?: () => void;
}

/** The built-in sign-in panel. */
export const SignIn: Component<SignInProps>;
/** A button that opens the panel in a dialog. */
export const SignInButton: Component<SignInProps>;
