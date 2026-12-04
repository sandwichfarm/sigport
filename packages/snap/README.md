# @sigport/nostr-snap

A MetaMask Snap that holds a Nostr key and signs with it. The key comes from the wallet's recovery phrase at the NIP-06 path, `m/44'/1237'/0'/0/0`. Any NIP-06 client shows the same identity for the same phrase.

sigport's `metamask` adapter uses it:

```ts
import { metamask } from '@sigport/core/adapters/metamask';
createSigport({ adapters: [metamask({ snapId: 'npm:@sigport/nostr-snap' })] });
```

Any other app can call it directly. [The MetaMask Snap](https://sigport.dev/docs/guide/metamask-snap) documents its methods, errors and compatibility rules.

> **Where it installs:** MetaMask Flask installs it today. Release MetaMask installs it once MetaMask has allowlisted it, because it uses protected permissions. MetaMask paused new third-party submissions on 30 November 2026, so the submission waits in [`allowlist/`](allowlist/) until they reopen.

## Methods

| Method | `params` | Result | Asks the person |
| --- | --- | --- | --- |
| `getPublicKey` | none | public key (hex) | no |
| `signEvent` | `{ event: { kind, created_at, tags, content } }` | the signed event | yes, every time |
| `nip44.encrypt` / `nip44.decrypt` | `{ pubkey, plaintext }` / `{ pubkey, ciphertext }` | payload / plaintext | no |
| `nip04.encrypt` / `nip04.decrypt` | `{ pubkey, plaintext }` / `{ pubkey, ciphertext }` | payload / plaintext | no |

## Permissions

| Permission | Why |
| --- | --- |
| `snap_getBip44Entropy`, coin type `1237` only | Derive the Nostr key on each request. It is never stored. |
| `endowment:rpc`, `dapps: true`, `snaps: false` | Let connected pages call it. Other Snaps cannot. |
| `snap_dialog` | The signing confirmation. |

`pnpm check` fails if the manifest asks for anything else.

## Developing

```sh
pnpm --filter @sigport/nostr-snap build    # bundle, and write its shasum into snap.manifest.json
pnpm --filter @sigport/nostr-snap test     # both Jest suites, against the built bundle
pnpm --filter @sigport/nostr-snap check    # what MetaMask's allowlist review asks for
pnpm --filter @sigport/nostr-snap serve    # serve at local:http://localhost:8080 for Flask
pnpm --filter @sigport/nostr-snap e2e <unzipped Flask for Chrome>   # the whole flow in real Flask
```

Build `@sigport/core` before testing (`pnpm build` at the root builds both). The second suite imports its built adapter.

### Tests

- **`test/index.test.ts`:** runs the built bundle in MetaMask's simulator (`@metamask/snaps-jest`). It covers:
  - the NIP-06 identity for a known phrase, and a stable key
  - the confirmation naming the site and showing the content, with long content cut
  - signing after approval, and nothing signed after a decline
  - forged `pubkey`/`id`/`sig` being ignored
  - malformed events and peer keys
  - both ciphers in both directions
  - unknown methods
- **`test/sigport.test.ts`:** sigport's real `SnapSigner` and `SnapAccount` (from `@sigport/core`), talking to the simulated Snap through an EIP-1193 shim. It covers connecting, signing (checked by sigport's own verification), restoring a remembered account, a decline, and both ciphers.
- **`e2e/flask.mjs`:** real MetaMask Flask in Playwright, driving sigport's adapter in a page. Get the `metamask-chrome-<version>-flask.0.zip` asset from https://github.com/MetaMask/metamask-extension/releases, check it against `SHA256SUMS`, and unzip it. The script then:
  1. imports a test phrase
  2. serves the Snap locally and checks that sigport detects MetaMask as `ready`
  3. approves the connect and install screens
  4. checks the identity against NIP-06
  5. approves and verifies a signature
  6. round-trips both ciphers

  `SHOTS=<dir>` keeps screenshots and `HEADED=1` shows the browser.

Verifying signatures inside Jest happens in a child Node process, because noble's byte checks don't hold across the Jest sandbox's realms. Jest stays on 29 because `@metamask/snaps-jest` requires it.

### Rules the code keeps

- **No `console` calls, no to-do comments, no `Math.random` in the bundle.** MetaMask's review asks for the first two. The third is why nostr-tools is imported by subpath (`nostr-tools/pure`, `/nip04`, `/nip44`): its root entry pulls in NIP-59's randomised timestamps.
- **`@metamask/snaps-sdk` is pinned to a version release MetaMask supports.** The build warns when `platformVersion` is ahead of release MetaMask.
- **The derivation never changes.** Changing it would give everyone a new identity.
- **One version in two places.** `package.json` and `snap.manifest.json` always carry the same version.

## Releasing

1. **Version and changelog:** set the version in `package.json` and `snap.manifest.json`, and add a `CHANGELOG.md` entry.
2. **Build:** `pnpm build` at the root. It writes the new shasum into the manifest. Commit that.
3. **Test:** `pnpm test`, `pnpm --filter @sigport/nostr-snap check`, and the Flask run.
4. **Publish:** `pnpm publish --access public` from `packages/snap`. Not `npm publish`: pnpm rewrites the `workspace:*` dev dependency on `@sigport/core`, and npm would ship it as written. Check that the published tarball's `snap.manifest.json` shasum matches the committed one (`npm pack @sigport/nostr-snap@<version>`).
5. **Allowlist:** allowlist the version. See [`allowlist/README.md`](allowlist/README.md).

## License

MIT
