# The MetaMask Snap

`@sigport/nostr-snap` is a MetaMask Snap that holds a Nostr key and signs with it. sigport's `metamask` adapter talks to it, and so can any app that follows the methods below.

```ts
import { metamask } from '@sigport/core/adapters/metamask';
createSigport({ adapters: [metamask({ snapId: 'npm:@sigport/nostr-snap' })] });
```

## Where it runs today

| MetaMask | Installs the Snap? |
| --- | --- |
| **Flask**, the developer build | Yes: from npm, or a local build at `local:http://localhost:8080` |
| **Release MetaMask** | Not yet. It installs only allowlisted Snaps, and this one isn't allowlisted yet |

The Snap asks for two protected permissions: `snap_getBip44Entropy`, to derive the key, and `endowment:rpc`, so pages can call it. Release MetaMask installs a Snap with protected permissions only after MetaMask has reviewed it and added that version to its registry. MetaMask paused new third-party submissions on 30 November 2026. The submission is prepared in [`packages/snap/allowlist`](https://github.com/sigport/sigport/tree/main/packages/snap/allowlist), ready for when it reopens.

Until then:

- **Leave `snapId` out in production.** MetaMask stays listed as "Not ready yet" and no one hits a refused install.
- **Pass it behind a flag** for testers on Flask.

## The identity

- **Derivation path:** `m/44'/1237'/0'/0/0`, the NIP-06 path. The Snap asks MetaMask for coin type 1237 and derives account 0, index 0. Any NIP-06 client given the wallet's recovery phrase shows the same identity.
- **Not stored:** the key is derived on every request and never stored. The Snap keeps no state.
- **One per wallet:** there is one identity per MetaMask recovery phrase.
- **Stable:** the derivation never changes, in any version. Changing it would give everyone a new identity.

## Methods

Every call is `wallet_invokeSnap` on MetaMask's provider. The page first connects with `wallet_requestSnaps`, which installs the Snap if needed. The shapes are those of browser extensions (NIP-07), and keys are 64 lowercase hex characters.

```ts
await provider.request({ method: 'wallet_requestSnaps', params: { 'npm:@sigport/nostr-snap': { version: '^0.1.0' } } });
await provider.request({
  method: 'wallet_invokeSnap',
  params: { snapId: 'npm:@sigport/nostr-snap', request: { method: 'signEvent', params: { event } } },
});
```

| Method | `params` | Result | Asks the person |
| --- | --- | --- | --- |
| `getPublicKey` | none | public key (hex) | no |
| `signEvent` | `{ event: { kind, created_at, tags, content } }` | the signed event | yes, every time |
| `nip44.encrypt` | `{ pubkey, plaintext }` | NIP-44 v2 payload | no |
| `nip44.decrypt` | `{ pubkey, ciphertext }` | plaintext | no |
| `nip04.encrypt` | `{ pubkey, plaintext }` | NIP-04 payload (`<base64>?iv=<base64>`) | no |
| `nip04.decrypt` | `{ pubkey, ciphertext }` | plaintext | no |

`signEvent`:

- **Signs only the template.** It reads `kind`, `created_at`, `tags` and `content`. A `pubkey`, `id` or `sig` sent along is ignored.
- **Checks the template.** `kind` and `created_at` must be integers, `content` a string, and `tags` an array of string arrays.
- **Shows the request first.** The confirmation names the asking site and the event's kind, and shows its content, cut to 600 characters.
- **Verifies before returning.** It checks its own signature.

Encryption and decryption don't ask, as with most signing extensions. Only sites the person connected can call the Snap, and a conversation key always includes this identity's key.

| Error code | Meaning |
| --- | --- |
| `4001` | The person declined |
| `-32601` | Unknown method |
| `-32602` | Missing or malformed parameters, including a peer key that isn't 64 lowercase hex characters |
| `-32603` | Anything else |

Within a major version (before 1.0.0, the minor version), methods, parameters, results and the derivation path stay as they are. Pin a range such as `^0.1.0`.

## Trying it in Flask

1. **Install Flask:** get MetaMask Flask from https://metamask.io/flask/, in a browser profile without release MetaMask.
2. **Serve the Snap:** run `pnpm --filter @sigport/nostr-snap build`, then `pnpm --filter @sigport/nostr-snap serve`. It serves at `local:http://localhost:8080`.
3. **Point an app at it:** use `metamask({ snapId: 'local:http://localhost:8080' })`. Flask asks to connect and install on the first sign-in.

After a rebuild, remove the Snap in Flask's settings and connect again.

The Snap's README covers the test suites and the scripted Flask run: [`packages/snap`](https://github.com/sigport/sigport/tree/main/packages/snap).
