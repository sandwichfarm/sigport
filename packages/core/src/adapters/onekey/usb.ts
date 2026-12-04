import { BaseAccount, type SerializedAccount } from 'applesauce-accounts';
import type { EventTemplate, NostrEvent } from 'applesauce-core/helpers/event';
import type { ISigner } from 'applesauce-signers';
import type { Availability, PageScope } from '../../types.js';
import { checkedWalletEvent, checkedWalletKey, restoreCommonFields } from '../_shared/wallet.js';

/** The parts of WebUSB used here (not in TypeScript's DOM types). */
interface UsbDeviceFilter { readonly vendorId: number; readonly productId: number }
interface WebUsb {
  requestDevice(options: { filters: UsbDeviceFilter[] }): Promise<unknown>;
  getDevices(): Promise<ReadonlyArray<{ vendorId: number; productId: number }>>;
}
type UsbScope = { navigator?: { usb?: WebUsb } };

/** NIP-06's first identity. The same seed gives the same key on any NIP-06 signer. */
export const NIP06_PATH = "m/44'/1237'/0'/0/0";

/** The USB ids OneKey devices answer to (`ONEKEY_WEBUSB_FILTER` in `@onekeyfe/hd-shared`). */
export const ONEKEY_USB_FILTERS: readonly UsbDeviceFilter[] = Object.freeze(
  [0x53c0, 0x53c1, 0x4f4a, 0x4f4b, 0x4f4c].map((productId) => ({ vendorId: 0x1209, productId })),
);

/** The largest event JSON OneKey firmware accepts (`NostrSignEvent.event`, 2048 bytes). */
export const MAX_EVENT_BYTES = 2048;

type Reply<T> = { success: true; payload: T } | { success: false; payload: { error?: string; code?: number } };

/**
 * The part of OneKey's hardware SDK (`@onekeyfe/hd-common-connect-sdk`) this
 * adapter calls. Passed in by the app, so apps that never use USB never load it.
 */
export interface OneKeySdk {
  init(settings: { env: string; debug?: boolean; fetchConfig?: boolean }): Promise<unknown>;
  on(event: string, listener: (message: { type: string }) => void): void;
  uiResponse(response: { type: string; payload: unknown }): void;
  searchDevices(): Promise<Reply<ReadonlyArray<{ connectId: string; deviceId?: string }>>>;
  getFeatures(connectId: string): Promise<Reply<{ device_id?: string }>>;
  nostrGetPublicKey(connectId: string, deviceId: string, params: { path: string; showOnOneKey?: boolean }): Promise<Reply<{ publicKey?: string; pub?: string }>>;
  nostrSignEvent(connectId: string, deviceId: string, params: { path: string; event: EventTemplate & { pubkey: string } }): Promise<Reply<{ event: { pubkey?: string; id?: string; sig?: string } }>>;
  nostrEncryptMessage(connectId: string, deviceId: string, params: { path: string; pubkey: string; plaintext: string; showOnOneKey?: boolean }): Promise<Reply<{ encryptedMessage: string }>>;
  nostrDecryptMessage(connectId: string, deviceId: string, params: { path: string; pubkey: string; ciphertext: string; showOnOneKey?: boolean }): Promise<Reply<{ decryptedMessage: string }>>;
}

/** What the device is waiting for: a press on it, its PIN, or nothing any more. */
export type DevicePrompt = 'button' | 'pin' | null;

/** How OneKey is reached over USB. */
export interface OneKeyUsbOptions {
  /** Loads OneKey's SDK: `() => import('@onekeyfe/hd-common-connect-sdk')`. */
  readonly sdk: () => Promise<OneKeySdk | { readonly default: OneKeySdk }>;
  /** `webusb` (the default) for a real device; `emulator` for OneKey's emulator bridge on localhost:21333. */
  readonly env?: 'webusb' | 'emulator';
  /** The key's derivation path. NIP-06's first identity by default; changing it changes the npub. */
  readonly path?: string;
  /** Told when the device waits for the person, so the app can say "Confirm on your OneKey". */
  readonly onPrompt?: (prompt: DevicePrompt) => void;
}

const usbOf = (scope: PageScope) => (scope as unknown as UsbScope).navigator?.usb;

/**
 * Whether a OneKey can be reached over USB here, without prompting: `ready` when
 * the browser remembers one, `possible` when WebUSB exists but none is paired yet.
 */
export async function usbState(scope: PageScope, env: OneKeyUsbOptions['env'] = 'webusb'): Promise<Availability> {
  if (env === 'emulator') return 'ready';
  const usb = usbOf(scope);
  if (!usb) return 'unsupported';
  const known = await usb.getDevices().catch(() => []);
  const matches = (device: { vendorId: number; productId: number }) => ONEKEY_USB_FILTERS.some((filter) => filter.vendorId === device.vendorId && filter.productId === device.productId);
  return known.some(matches) ? 'ready' : 'possible';
}

/** Turn an SDK failure into a sigport error code. */
export function deviceError(payload: { error?: string; code?: number } | undefined): Error {
  const text = (payload?.error ?? '').toLowerCase();
  const code = payload?.code;
  if (code === 802 || code === 803 || text.includes('cancel')) return new Error('denied:device-rejected');
  if (code === 117 || text.includes('busy')) return new Error('unavailable:device-busy');
  if (text.includes('not initialized')) return new Error('unavailable:device-not-set-up');
  if (code === 412 || code === 414 || code === 415) return new Error('unavailable:firmware-outdated');
  if (code === 105 || code === 901 || text.includes('not found')) return new Error('unavailable:device-unplugged');
  return new Error('unavailable:device-error');
}

function unwrap<T>(reply: Reply<T>): T {
  if (!reply.success) throw deviceError(reply.payload);
  return reply.payload;
}

/**
 * Signs on a OneKey over USB through OneKey's SDK. Connects on first use, so a
 * restored account reaches the device the browser already allowed, without a prompt.
 */
export class OneKeyUsbSigner implements ISigner {
  private sdk: Promise<OneKeySdk> | undefined;
  private device: Promise<{ connectId: string; deviceId: string }> | undefined;
  private pubkey: string | undefined;
  readonly nip04: NonNullable<ISigner['nip04']>;

  constructor(private readonly options: OneKeyUsbOptions) {
    this.nip04 = {
      encrypt: async (pubkey, plaintext) => this.call((sdk, id, did) => sdk.nostrEncryptMessage(id, did, { path: this.path, pubkey, plaintext, showOnOneKey: false })).then((r) => r.encryptedMessage),
      decrypt: async (pubkey, ciphertext) => this.call((sdk, id, did) => sdk.nostrDecryptMessage(id, did, { path: this.path, pubkey, ciphertext, showOnOneKey: false })).then((r) => r.decryptedMessage),
    };
  }

  private get path(): string {
    return this.options.path ?? NIP06_PATH;
  }

  private load(): Promise<OneKeySdk> {
    this.sdk ??= (async () => {
      const loaded = await this.options.sdk();
      // ES modules give the SDK as \`default\`, and CommonJS interop can nest it once more.
      let sdk: unknown = loaded;
      while (sdk && typeof (sdk as OneKeySdk).init !== 'function' && 'default' in (sdk as object)) sdk = (sdk as { default: unknown }).default;
      if (!sdk || typeof (sdk as OneKeySdk).init !== 'function') throw new Error('unavailable:usb-unconfigured');
      return this.started(sdk as OneKeySdk);
    })();
    this.sdk.catch(() => (this.sdk = undefined));
    return this.sdk;
  }

  private async started(sdk: OneKeySdk): Promise<OneKeySdk> {
    {
      await sdk.init({ env: this.options.env ?? 'webusb', debug: false, fetchConfig: false });
      sdk.on('UI_EVENT', (message) => {
        if (message.type === 'ui-request_pin') {
          this.options.onPrompt?.('pin');
          sdk.uiResponse({ type: 'ui-receive_pin', payload: '@@ONEKEY_INPUT_PIN_IN_DEVICE' });
        } else if (message.type === 'ui-button') this.options.onPrompt?.('button');
        else if (message.type === 'ui-close_window') this.options.onPrompt?.(null);
      });
      return sdk;
    }
  }

  private find(): Promise<{ connectId: string; deviceId: string }> {
    this.device ??= (async () => {
      const sdk = await this.load();
      // A device can take a moment to show up after the SDK starts; look a few times.
      let [first] = unwrap(await sdk.searchDevices());
      for (let tries = 0; !first && tries < 3; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        [first] = unwrap(await sdk.searchDevices());
      }
      if (!first) throw new Error('unavailable:device-unplugged');
      const features = unwrap(await sdk.getFeatures(first.connectId));
      return { connectId: first.connectId, deviceId: features.device_id ?? first.deviceId ?? '' };
    })();
    this.device.catch(() => (this.device = undefined));
    return this.device;
  }

  private async call<T>(run: (sdk: OneKeySdk, connectId: string, deviceId: string) => Promise<Reply<T>>): Promise<T> {
    const sdk = await this.load();
    const { connectId, deviceId } = await this.find();
    try {
      const reply = await run(sdk, connectId, deviceId);
      if (!reply.success) this.device = undefined;
      return unwrap(reply);
    } finally {
      this.options.onPrompt?.(null);
    }
  }

  /** The device's public key at the path, read without a screen to approve. */
  async getPublicKey(): Promise<string> {
    if (this.pubkey) return this.pubkey;
    const reply = await this.call((sdk, id, did) => sdk.nostrGetPublicKey(id, did, { path: this.path, showOnOneKey: false }));
    this.pubkey = checkedWalletKey(reply.publicKey ?? reply.pub);
    return this.pubkey;
  }

  /**
   * Have the device sign. It answers with only `pubkey`, `id` and `sig`, so the
   * event is put back together here and checked before anything trusts it.
   *
   * @throws `unavailable:event-too-large` for events the firmware refuses, before the device is asked.
   */
  async signEvent(template: EventTemplate): Promise<NostrEvent> {
    const pubkey = await this.getPublicKey();
    const event = { kind: template.kind, content: template.content, tags: template.tags, created_at: template.created_at, pubkey };
    if (new TextEncoder().encode(JSON.stringify(event)).length > MAX_EVENT_BYTES) throw new Error('unavailable:event-too-large');
    const { event: signed } = await this.call((sdk, id, did) => sdk.nostrSignEvent(id, did, { path: this.path, event }));
    if (signed.pubkey && signed.pubkey !== pubkey) throw new Error('invalid:wallet-signature');
    return checkedWalletEvent({ ...event, id: signed.id, sig: signed.sig });
  }
}

/**
 * Ask the browser for a OneKey. Must run straight from the person's click, before
 * anything else is awaited, or the browser refuses to show its chooser.
 */
export async function chooseUsbDevice(scope: PageScope): Promise<void> {
  const usb = usbOf(scope);
  if (!usb) throw new Error('unavailable:usb-unsupported');
  try {
    await usb.requestDevice({ filters: [...ONEKEY_USB_FILTERS] });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'NotFoundError') throw new Error('denied:usb-chooser-closed');
    throw reason;
  }
}

/**
 * An account whose key a OneKey holds, reached over USB. Remembered by public key
 * only; on restore it signs through whatever device the browser already allowed.
 */
export class OneKeyUsbAccount extends BaseAccount<OneKeyUsbSigner, undefined, unknown> {
  static readonly type = 'onekey-usb';
  /** Set by the adapter, so restored accounts reach the device the same way. */
  static options: OneKeyUsbOptions | undefined;

  override toJSON(): SerializedAccount<undefined, unknown> {
    return this.saveCommonFields({ signer: undefined });
  }

  static fromJSON(json: SerializedAccount<undefined, unknown>): OneKeyUsbAccount {
    const options = OneKeyUsbAccount.options;
    const signer = options ? new OneKeyUsbSigner(options) : new OneKeyUsbSigner({ sdk: () => Promise.reject(new Error('unavailable:usb-unconfigured')) });
    return restoreCommonFields(new OneKeyUsbAccount(json.pubkey, signer), json);
  }

  /** Pick the device (on the web, from the person's click), then read its key. */
  static async connect(options: OneKeyUsbOptions, scope: PageScope): Promise<OneKeyUsbAccount> {
    if ((options.env ?? 'webusb') === 'webusb') await chooseUsbDevice(scope);
    const signer = new OneKeyUsbSigner(options);
    return new OneKeyUsbAccount(await signer.getPublicKey(), signer);
  }
}
