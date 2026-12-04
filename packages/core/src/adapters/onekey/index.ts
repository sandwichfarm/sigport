import { BaseAccount, type SerializedAccount } from 'applesauce-accounts';
import { defineAdapter } from '../../define.js';
import type { Availability, PageScope } from '../../types.js';
import { WalletProviderSigner, providerState, restoreCommonFields, type WalletNostrProvider } from '../_shared/wallet.js';
import { ONEKEY_LOGO } from './logo.js';
import { OneKeyUsbAccount, usbState, type OneKeyUsbOptions } from './usb.js';

export { MAX_EVENT_BYTES, NIP06_PATH, ONEKEY_USB_FILTERS, OneKeyUsbAccount, OneKeyUsbSigner, deviceError, usbState, type DevicePrompt, type OneKeySdk, type OneKeyUsbOptions } from './usb.js';

/** OneKey's provider in a page, when the wallet injected one. */
export function oneKeyProvider(scope: PageScope = globalThis as PageScope): WalletNostrProvider | undefined {
  return (scope.$onekey as { nostr?: WalletNostrProvider } | undefined)?.nostr;
}

/**
 * An account whose key OneKey holds. It is remembered by type and public key
 * only; on restore it signs through whatever OneKey provider the page has.
 */
export class OneKeyAccount extends BaseAccount<WalletProviderSigner, undefined, unknown> {
  static readonly type = 'onekey';

  override toJSON(): SerializedAccount<undefined, unknown> {
    return this.saveCommonFields({ signer: undefined });
  }

  static fromJSON(json: SerializedAccount<undefined, unknown>): OneKeyAccount {
    return restoreCommonFields(new OneKeyAccount(json.pubkey, new WalletProviderSigner(() => oneKeyProvider())), json);
  }

  /** Ask OneKey for its identity. */
  static async connect(scope?: PageScope): Promise<OneKeyAccount> {
    const signer = new WalletProviderSigner(() => oneKeyProvider(scope));
    return new OneKeyAccount(await signer.getPublicKey(), signer);
  }
}

/** How a OneKey is reached: through OneKey's browser extension, over USB, or both. */
export type OneKeyTransport = 'extension' | 'usb';

/** What `onekey()` is told. */
export interface OneKeyOptions {
  readonly logo?: string;
  /** USB sign-in, through OneKey's SDK. Without it, the row uses the extension only. */
  readonly usb?: OneKeyUsbOptions;
  /** Which ways the row tries, extension first. Both by default; USB needs `usb`. */
  readonly transports?: readonly OneKeyTransport[];
}

const withUsb = (options: OneKeyUsbOptions): OneKeyUsbOptions => {
  OneKeyUsbAccount.options = options;
  return options;
};

/**
 * Sign in with OneKey: one row that uses OneKey's extension when the page has
 * it, and otherwise the device over USB (when `usb` is given).
 *
 * @example
 * ```ts
 * onekey({ usb: { sdk: () => import('@onekeyfe/hd-common-connect-sdk') } });
 * onekey({ transports: ['extension'] }); // extension only
 * ```
 */
export const onekey = (options: OneKeyOptions = {}) => {
  const transports = options.transports ?? ['extension', 'usb'];
  const viaExtension = transports.includes('extension');
  const usb = transports.includes('usb') && options.usb ? withUsb(options.usb) : undefined;
  const detect = async (scope: PageScope): Promise<Availability> => {
    const extension: Availability = viaExtension ? providerState(oneKeyProvider(scope)) : 'missing';
    if (extension === 'ready' || !usb) return extension;
    const overUsb = await usbState(scope, usb.env);
    return overUsb === 'unsupported' && viaExtension ? extension : overUsb;
  };
  return defineAdapter({
    id: 'onekey',
    kind: 'wallet',
    label: 'OneKey',
    note: 'Key from your wallet',
    logo: options.logo ?? ONEKEY_LOGO,
    links: { info: 'https://onekey.so/download/', download: 'https://onekey.so/download/' },
    notes: { missing: 'Not installed', outdated: 'Needs an update', unsupported: "Can't sign here", possible: 'Plug in by USB' },
    accounts: usb ? [OneKeyAccount, OneKeyUsbAccount] : [OneKeyAccount],
    accountTypes: usb ? ['onekey', 'onekey-usb'] : ['onekey'],
    detect: ({ scope }) => detect(scope),
    connect: ({ scope }) => (viaExtension && oneKeyProvider(scope) ? OneKeyAccount.connect(scope) : usb ? OneKeyUsbAccount.connect(usb, scope) : OneKeyAccount.connect(scope)),
  });
};

/**
 * OneKey over USB as a row of its own, for apps that want the extension and the
 * device listed apart: `[onekey({ transports: ['extension'] }), onekeyUsb({ sdk })]`.
 */
export const onekeyUsb = (options: OneKeyUsbOptions & { readonly logo?: string }) => {
  const usb = withUsb(options);
  return defineAdapter({
    id: 'onekey-usb',
    kind: 'wallet',
    label: 'OneKey by USB',
    note: 'Hardware wallet, no extension',
    logo: options.logo ?? ONEKEY_LOGO,
    links: { info: 'https://onekey.so/download/' },
    notes: { unsupported: 'Needs Chrome or Edge on a computer', possible: 'Plug in by USB' },
    accounts: [OneKeyUsbAccount],
    accountTypes: ['onekey-usb'],
    detect: ({ scope }) => usbState(scope, usb.env),
    connect: ({ scope }) => OneKeyUsbAccount.connect(usb, scope),
  });
};
