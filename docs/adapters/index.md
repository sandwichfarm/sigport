# Built-in adapters

Each adapter is a folder in [`packages/core/src/adapters/`](https://github.com/sigport/sigport/tree/main/packages/core/src/adapters), importable on its own from `@sigport/core/adapters/<id>`.

## extension

A browser extension that signs for pages ([NIP-07](https://github.com/nostr-protocol/nips/blob/master/07.md)).

```ts
import { extension } from '@sigport/core/adapters/extension';
extension({ apps?, appsLimit?, appsMore?, label?, note? });
```

- **Detection:** finds a `window.nostr` that isn't OneKey's or OKX Wallet's (wallets put a provider there too).
- **Signing in:** one click.
- **Catalog:** the row's ⓘ opens a list of extensions. When none is installed, the row itself opens it. The list includes Alby, nos2x, nos2x-fox, Keys.band, Soapbox Signer, Flamingo, frost2x (threshold signing with FROSTR) and Nostash. Only Alby can be identified once installed (`window.alby`); the others all look like `window.nostr`.

## remote

A signer on another device ([NIP-46](https://github.com/nostr-protocol/nips/blob/master/46.md)).

```ts
import { remote, exportSession, isRemoteAccount, DEFAULT_PAIRING_RELAYS } from '@sigport/core/adapters/remote';
remote({ relays?, dropAfterMs?, pool?, permissions?, kinds?, apps?, appsLimit?, appsMore?, autoPairing?, scheme?, label?, note? });
```

- **Signing in:** show a `nostrconnect://` QR code and wait for the signer to accept, or paste the `bunker://` code the signer gives.
- **`relays`:** where the pairing code asks the signer to answer, tried in order. sigport checks each before showing a code and uses the first that answers. Defaults to `DEFAULT_PAIRING_RELAYS`. The person can change them; see [Pairing relays](../guide/apps#pairing-relays).
- **`dropAfterMs`:** if the relay stays disconnected this long while the code is shown, a new code is made on the next relay. 5000 by default.
- **`pool`:** an applesauce `RelayPool` to share. A new one is made otherwise.
- **`permissions`:** [NIP-46 permissions](https://github.com/nostr-protocol/nips/blob/master/46.md#permissions) to ask the signer for, such as `sign_event:1` or `nip44_encrypt`. None by default, so the signer decides.
- **`kinds`:** event kinds to ask permission to sign, added to `permissions`. `kinds: [1, 30023]` asks for `get_public_key`, `sign_event:1` and `sign_event:30023`. Both options apply to the pairing code (as its `perms`) and to a pasted `bunker://` code (with the `connect` request).
- **Catalog:** shown under the form. It includes Amber, Primal, Aegis, Clave, Nsec.app and Keycast.

### Signing from a server

An app that posts for someone after they close the browser (scheduled posts, a bot, a background worker) can pair in the browser with sigport, then hand the session to its server once:

```ts
import { createSigport } from '@sigport/core';
import { remote, exportSession, isRemoteAccount } from '@sigport/core/adapters/remote';

const sigport = createSigport({
  adapters: [remote({ kinds: [1, 30023] })],
  storage: null, // the server keeps the session; the browser doesn't need to
});

// subscribe() runs on every change, so send each session once.
let sent: string | undefined;
sigport.subscribe(({ active }) => {
  if (!isRemoteAccount(active) || active.pubkey === sent) return;
  sent = active.pubkey;
  void fetch('/api/session', { method: 'POST', body: exportSession(active) });
});
```

```ts
// On the server
import { NostrConnectSigner } from 'applesauce-signers';
const signer = await NostrConnectSigner.fromNbunksec(nbunksec, { pool });
```

- **`exportSession(account)`:** the session as an `nbunksec`. It throws `invalid:not-remote-account` for any other account. `isRemoteAccount(account)` tells you first.
- **The `nbunksec` is a secret.** It holds the client key the signer trusts, so anyone with it can ask the signer to sign. Send it over HTTPS only, and store it like a password.
- **Use `storage: null`** (or a `StorageLike` you control) when the session goes to a server. Otherwise the same client key also stays in `localStorage`, at `sigport:accounts:v1`.

## metamask

MetaMask, through a Snap that holds a Nostr key.

```ts
import { metamask } from '@sigport/core/adapters/metamask';
metamask({ snapId?, logo? });
```

- **Detection:** MetaMask is found by EIP-6963 announcement, never through `window.ethereum`. Without `snapId` it is listed as "Not ready yet". If it is too old for Snaps, it shows "Needs an update".
- **Signing in:** one click. MetaMask asks to install the Snap the first time.
- **The Snap:** sigport's own is `npm:@sigport/snap`. It isn't the default, because release MetaMask installs it only once MetaMask allowlists it. Until then it runs in MetaMask Flask. See [The MetaMask Snap](../guide/metamask-snap).

## onekey

The OneKey wallet (`window.$onekey.nostr`).

```ts
import { onekey, onekeyUsb } from '@sigport/core/adapters/onekey';
```

- **Signing in:** one click.
- **Checks:** every key and signature the wallet returns is verified before it is trusted.
- **Remembering:** by public key only.

### OneKey over USB

Give `onekey` OneKey's SDK and the same row also reaches the device over WebUSB when OneKey's extension is not in the page. Install `@onekeyfe/hd-common-connect-sdk` yourself; it is only loaded when someone signs in this way.

```ts
onekey({ usb: { sdk: () => import('@onekeyfe/hd-common-connect-sdk') } }); // one row: extension, else USB
onekey({ transports: ['extension'] });                                       // extension only
[onekey({ transports: ['extension'] }), onekeyUsb({ sdk })];                 // two rows
```

- **Detection:** a device the browser already allowed makes the row ready, with no prompt. Otherwise the row waits under "Other sign-in options" as *Plug in by USB*. Without WebUSB (Safari, Firefox, phones) it is not offered.
- **Signing in:** the browser's device chooser, then the PIN on the device. The key is NIP-06's first identity (`m/44'/1237'/0'/0/0`), so the same seed gives the same npub in any NIP-06 signer. Set `path` to use another.
- **Signing:** every event needs a press on the device, often with the panel closed. `onPrompt` is told `'button'` while the device waits and `null` when it is done, so you can say "Confirm on your OneKey".
- **Limits:** OneKey firmware signs events of up to 2048 bytes (`unavailable:event-too-large` otherwise) and encrypts with NIP-04 only.
- **Testing without a device:** `env: 'emulator'` talks to OneKey's emulator bridge on `localhost:21333`.

## passkey

A key from the device's screen lock. The passkey's secret (WebAuthn PRF) is turned into a Nostr key every time it is used, and nothing is written down.

```ts
import { passkey, DEFAULT_DERIVATION } from '@sigport/core/adapters/passkey';
passkey({ salt?, info?, rpName?, defaultName? });
```

- **Detection:** passkeys with secrets, without prompting.
- **Signing in:** **Use my passkey**, or **Make a new passkey**.
- **Remembering:** a remembered passkey account is locked until its passkey is used again.

::: warning
`salt` and `info` decide every key. Set them once, and never change them.
:::

## local

A new key, made here and encrypted with a password ([NIP-49](https://github.com/nostr-protocol/nips/blob/master/49.md)).

```ts
import { local } from '@sigport/core/adapters/local';
local({ minPassword? }); // 12 by default
```

A remembered local account asks for its password before it signs.

## readonly

Watch as anyone, sign nothing. Accepts hex, `npub`, `nprofile` or a NIP-05 address. Bech32 is read in either letter case.

```ts
import { readonly, locatePerson, locateProfile } from '@sigport/core/adapters/readonly';
readonly({ locate? }); // locate: (input) => Promise<hex pubkey | { pubkey, relays }>, or throw 'invalid:person'

await locatePerson('nprofile1…');  // '3bf0…'
await locateProfile('nprofile1…'); // { pubkey: '3bf0…', relays: ['wss://…'] }
```

Pass `locate` to find people with the host's own lookup instead of `locatePerson`. `locateProfile` also returns the relays an `nprofile` names, or that a NIP-05 address's `nostr.json` lists, so the person's profile can be fetched from them. The adapter keeps those relays on the account, as `account.metadata.relays`, whichever lookup found them.

## guest

A throwaway key that lives in memory and is gone when the tab closes. It is never saved.

```ts
import { guest } from '@sigport/core/adapters/guest';
guest({ label?, note?, name? });
```
