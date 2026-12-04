import { PrivateKeySigner } from 'applesauce-signers';
import { describe, expect, it } from 'vitest';
import { onekey, onekeyUsb } from '../src/adapters/onekey/index.js';
import { MAX_EVENT_BYTES, OneKeyUsbSigner, deviceError, usbState, type OneKeySdk } from '../src/adapters/onekey/usb.js';
import { planSignIn } from '../src/plan.js';
import type { PageScope } from '../src/types.js';

/** OneKey's SDK as the device answers it: only pubkey, id and sig come back from signing. */
function fakeSdk(key: PrivateKeySigner, overrides: Partial<OneKeySdk> = {}): OneKeySdk {
  const ok = <T>(payload: T) => ({ success: true as const, payload });
  return {
    init: async () => undefined,
    on: () => undefined,
    uiResponse: () => undefined,
    searchDevices: async () => ok([{ connectId: '1' }]),
    getFeatures: async () => ok({ device_id: 'D' }),
    nostrGetPublicKey: async () => ok({ publicKey: await key.getPublicKey() }),
    nostrSignEvent: async (_c, _d, { event }) => {
      const signed = await key.signEvent(event);
      return ok({ event: { pubkey: signed.pubkey, id: signed.id, sig: signed.sig } });
    },
    nostrEncryptMessage: async (_c, _d, { pubkey, plaintext }) => ok({ encryptedMessage: await key.nip04.encrypt(pubkey, plaintext) }),
    nostrDecryptMessage: async (_c, _d, { pubkey, ciphertext }) => ok({ decryptedMessage: await key.nip04.decrypt(pubkey, ciphertext) }),
    ...overrides,
  };
}

const scopeWith = (usb?: { getDevices: () => Promise<{ vendorId: number; productId: number }[]>; requestDevice?: () => Promise<unknown> }) =>
  ({ navigator: usb ? { usb: { requestDevice: async () => ({}), ...usb } } : {} }) as unknown as PageScope;

describe('OneKey over USB', () => {
  it('puts the event back together from pubkey, id and sig, and checks it', async () => {
    const key = new PrivateKeySigner();
    const signer = new OneKeyUsbSigner({ sdk: async () => fakeSdk(key) });
    const event = await signer.signEvent({ kind: 1, content: 'hi', tags: [], created_at: 1 });
    expect(event).toMatchObject({ kind: 1, content: 'hi', pubkey: await key.getPublicKey() });
  });

  it('refuses a signature that does not check out', async () => {
    const key = new PrivateKeySigner();
    const sdk = fakeSdk(key, { nostrSignEvent: async () => ({ success: true, payload: { event: { id: 'aa'.repeat(32), sig: 'bb'.repeat(64) } } }) });
    await expect(new OneKeyUsbSigner({ sdk: async () => sdk }).signEvent({ kind: 1, content: 'hi', tags: [], created_at: 1 })).rejects.toThrow('invalid:wallet-signature');
  });

  it('refuses events too large for the firmware before asking the device', async () => {
    let asked = false;
    const sdk = fakeSdk(new PrivateKeySigner(), { nostrSignEvent: async () => ((asked = true), { success: false, payload: {} }) });
    const big = 'x'.repeat(MAX_EVENT_BYTES);
    await expect(new OneKeyUsbSigner({ sdk: async () => sdk }).signEvent({ kind: 1, content: big, tags: [], created_at: 1 })).rejects.toThrow('unavailable:event-too-large');
    expect(asked).toBe(false);
  });

  it('encrypts with NIP-04 on the device', async () => {
    const key = new PrivateKeySigner();
    const peer = await new PrivateKeySigner().getPublicKey();
    const signer = new OneKeyUsbSigner({ sdk: async () => ({ default: fakeSdk(key) }) });
    expect(await signer.nip04.decrypt(peer, await signer.nip04.encrypt(peer, 'hi'))).toBe('hi');
  });

  it('names what went wrong on the device', () => {
    expect(deviceError({ code: 803 }).message).toBe('denied:device-rejected');
    expect(deviceError({ error: 'Failure_NotInitialized,Device not initialized', code: 800 }).message).toBe('unavailable:device-not-set-up');
    expect(deviceError({ code: 117 }).message).toBe('unavailable:device-busy');
    expect(deviceError({ code: 414 }).message).toBe('unavailable:firmware-outdated');
  });

  it('is ready for a remembered device, possible for none, unsupported without WebUSB', async () => {
    expect(await usbState(scopeWith({ getDevices: async () => [{ vendorId: 0x1209, productId: 0x53c1 }] }))).toBe('ready');
    expect(await usbState(scopeWith({ getDevices: async () => [] }))).toBe('possible');
    expect(await usbState(scopeWith())).toBe('unsupported');
  });

  it('lists a possible row behind other options, usable, without leading the list', () => {
    const plan = planSignIn([
      { id: 'passkey', kind: 'passkey', availability: 'ready' },
      { id: 'onekey', kind: 'wallet', availability: 'possible' },
    ]);
    expect(plan.shown.map((row) => row.id)).toEqual(['passkey']);
    expect(plan.others).toEqual([{ id: 'onekey', kind: 'wallet', emphasis: 'quiet', usable: true, state: 'possible' }]);
  });

  it('uses the extension first, then USB, as configured', async () => {
    const usb = { sdk: async () => fakeSdk(new PrivateKeySigner()) };
    const withExtension = { $onekey: { nostr: { signEvent: () => undefined } }, navigator: {} } as unknown as PageScope;
    const withoutExtension = scopeWith({ getDevices: async () => [] });
    const detect = (adapter: ReturnType<typeof onekey>, scope: PageScope) => adapter.detect!({ scope, waitMs: 0 });
    expect(await detect(onekey({ usb }), withExtension)).toBe('ready');
    expect(await detect(onekey({ usb }), withoutExtension)).toBe('possible');
    expect(await detect(onekey(), withoutExtension)).toBe('missing');
    expect(await detect(onekey({ usb, transports: ['extension'] }), withoutExtension)).toBe('missing');
    expect(await detect(onekeyUsb(usb), withExtension)).toBe('unsupported');
    expect(onekeyUsb(usb).id).toBe('onekey-usb');
  });

  it('asks the browser for the device first, and treats a closed chooser as a no', async () => {
    const closed = scopeWith({ getDevices: async () => [], requestDevice: async () => Promise.reject(new DOMException('none', 'NotFoundError')) });
    const adapter = onekey({ usb: { sdk: async () => fakeSdk(new PrivateKeySigner()) } });
    await expect(adapter.connect!({ scope: closed, values: {}, signal: new AbortController().signal, app: { name: 'x' } })).rejects.toThrow('denied:usb-chooser-closed');
    const account = await adapter.connect!({ scope: scopeWith({ getDevices: async () => [] }), values: {}, signal: new AbortController().signal, app: { name: 'x' } });
    expect(account.type).toBe('onekey-usb');
  });
});
