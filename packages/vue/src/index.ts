import { createSigport, type Sigport, type SigportOptions, type SigportState } from '@sigport/core';
import type { Animations, Motion, SignInDetail, SigportSignIn, Strings } from '@sigport/elements';
import type { IAccount } from 'applesauce-accounts';
import { defineComponent, h, inject, onMounted, onScopeDispose, provide, ref, shallowRef, watchEffect, type InjectionKey, type PropType, type ShallowRef } from 'vue';

const KEY: InjectionKey<Sigport> = Symbol('sigport');

/**
 * Share one session with every component below.
 *
 * @example
 * ```ts
 * provideSigport(createSigport({ adapters: all() }));
 * ```
 */
export function provideSigport(sigport: Sigport): Sigport {
  provide(KEY, sigport);
  return sigport;
}

/** Make a session, detect, and provide it to the components below. */
export function createAndProvideSigport(options: SigportOptions): Sigport {
  const sigport = provideSigport(createSigport(options));
  onMounted(() => void sigport.detect());
  return sigport;
}

/**
 * The session's state as a reactive ref. Build any UI from it.
 *
 * @param sigport - The session; the provided one when omitted.
 * @example
 * ```ts
 * const state = useSigport();
 * // state.value.active, state.value.plan, …
 * ```
 */
export function useSigport(sigport?: Sigport): Readonly<ShallowRef<SigportState>> {
  const session = sigport ?? inject(KEY, null);
  if (!session) throw new Error('useSigport needs a session, or provideSigport() above it.');
  const state = shallowRef(session.getState());
  const stop = session.subscribe((next) => (state.value = next));
  onScopeDispose(stop);
  return state;
}

const props = {
  sigport: Object as PropType<Sigport>,
  theme: { type: String as PropType<'light' | 'dark' | 'auto'>, default: 'auto' },
  include: String,
  exclude: String,
  appName: String,
  snapId: String,
  hideApps: { type: [Boolean, String, Array] as PropType<boolean | string | readonly string[]>, default: false },
  hideChevrons: Boolean,
  sides: String as PropType<'all' | 'disabled' | 'none'>,
  pasteFirst: Boolean,
  appsLimit: [Number, String] as PropType<number | 'auto' | 'none'>,
  appsMore: String,
  manualPairing: Boolean,
  compact: Boolean,
  relayTimeout: Number,
  suggestRelays: Boolean,
  relayMonitors: [String, Array] as PropType<string | readonly string[]>,
  monitorPubkeys: [String, Array] as PropType<string | readonly string[]>,
  monitorMaxAge: String,
  relays: [String, Array] as PropType<string | readonly string[]>,
  namespace: String,
  hideFooter: Boolean,
  motion: String as PropType<Motion>,
  animations: Object as PropType<Animations>,
  strings: Object as PropType<Partial<Strings>>,
  bare: Boolean,
};

const joined = (value: string | readonly string[] | undefined): string | undefined => (value === undefined || typeof value === 'string' ? value : value.join(','));

function wrapper(tag: 'sigport-signin' | 'sigport-button', name: string) {
  return defineComponent({
    name,
    props,
    emits: { signin: (_account: IAccount) => true, signout: () => true },
    setup(p, { emit }) {
      const element = ref<SigportSignIn | null>(null);
      const provided = inject(KEY, null);
      onMounted(() => void import('@sigport/elements/define'));
      watchEffect(() => {
        const node = element.value;
        if (!node) return;
        const sigport = p.sigport ?? provided;
        if (sigport) node.sigport = sigport;
        if (p.strings) node.strings = p.strings;
        node.animations = p.animations;
      });
      return () =>
        h(tag, {
          ref: element,
          theme: p.theme,
          include: p.include,
          exclude: p.exclude,
          'app-name': p.appName,
          'snap-id': p.snapId,
          'hide-apps': p.hideApps === true ? '' : p.hideApps ? joined(p.hideApps as string | readonly string[]) : undefined,
          'hide-chevrons': p.hideChevrons ? '' : undefined,
          sides: p.sides,
          'paste-first': p.pasteFirst ? '' : undefined,
          'apps-limit': p.appsLimit,
          'apps-more': p.appsMore,
          'manual-pairing': p.manualPairing ? '' : undefined,
          compact: p.compact ? '' : undefined,
          'relay-timeout': p.relayTimeout,
          'suggest-relays': p.suggestRelays ? '' : undefined,
          'relay-monitors': joined(p.relayMonitors),
          'monitor-pubkeys': joined(p.monitorPubkeys),
          'monitor-max-age': p.monitorMaxAge,
          relays: joined(p.relays),
          namespace: p.namespace,
          'hide-footer': p.hideFooter ? '' : undefined,
          motion: p.motion,
          bare: p.bare ? '' : undefined,
          onSigportSignin: (event: CustomEvent<SignInDetail>) => emit('signin', event.detail.account),
          onSigportSignout: () => emit('signout'),
        });
    },
  });
}

/**
 * The built-in sign-in panel.
 *
 * @example
 * ```vue
 * <SignIn exclude="metamask,onekey" app-name="My app" @signin="onSignIn" />
 * ```
 */
export const SignIn = wrapper('sigport-signin', 'SigportSignIn');

/** A button that opens the panel in a dialog. */
export const SignInButton = wrapper('sigport-button', 'SigportSignInButton');

export type { Sigport, SigportOptions, SigportState };
