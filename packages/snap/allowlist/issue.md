Title: [New Snap] sigport Nostr Signer

<!-- labels (from the template): allowlist, allowlist-new-snap -->

**sigport Nostr Signer** (`npm:@sigport/nostr-snap`) gives a MetaMask user a Nostr identity. The key is derived from the Secret Recovery Phrase at the NIP-06 path, `m/44'/1237'/0'/0/0`. Connected sites can read the public key, ask for a signature, and encrypt and decrypt NIP-44 and NIP-04 messages, with the method shapes of Nostr browser extensions (NIP-07). Every signature needs the user's approval, in a dialog that names the site, the event's kind and its content.

**Permissions**

| Permission | Why |
| --- | --- |
| `snap_getBip44Entropy` (coin type `1237` only) | Derive the Nostr key on each request; it is never stored |
| `endowment:rpc` (`dapps: true`, `snaps: false`) | Connected pages call it; other Snaps cannot |
| `snap_dialog` | The signing confirmation |

**Versions:** `0.1.0`, checksum `mLZ/807pJTIWgk45Vfp1nKEM40h+uAaRNlyTVztXSDo=`

## Checklist

All items in the list below needs to be satisfied.

- [ ] Is the Snap repository publicly accessible and linked in this ticket? https://github.com/sigport/sigport/tree/main/packages/snap
- [ ] Is the Snap distributed on [npm](https://www.npmjs.com/) and linked in this ticket? https://www.npmjs.com/package/@sigport/nostr-snap
- [ ] Has an audit been performed and the audit report attached or linked in this issue? <!-- auditor and public report URL -->
- [ ] Is a complete list of discovered vulnerabilities from the audit documented in this issue? <!-- list, or "none" -->
- [ ] For vulnerabilities that have been deemed necessary to be addressed, are the links to the fixes attached to this issue? <!-- audited commit and fix commit -->
- [ ] For vulnerabilities that have been deemed not necessary to be addressed, is a reason for each of them documented in this issue?
- [ ] The corresponding pull request in this repo has been merged.

**Snapper:** two findings, both risk 1, both the property name `created_at`. NIP-01 defines that field name.

**Testing:** the Snap has two Jest suites in MetaMask's simulator (`@metamask/snaps-jest`):
- one tests the Snap's own methods
- one drives the sigport client against the Snap

A Playwright run also installs it in MetaMask Flask 13.59.0. That run checks that the derived key matches NIP-06 for a known phrase, approves a signature and verifies it, and round-trips both ciphers. Details: https://github.com/sigport/sigport/tree/main/packages/snap#tests
