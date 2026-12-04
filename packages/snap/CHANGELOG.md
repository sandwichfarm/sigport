# Changelog

## 0.1.0

- First release. A Nostr key derived from the wallet's recovery phrase at `m/44'/1237'/0'/0/0` (NIP-06).
- Methods: `getPublicKey`, `signEvent` (confirmed by the person every time), and `nip44.encrypt`/`nip44.decrypt` and `nip04.encrypt`/`nip04.decrypt`.
- Permissions: `snap_getBip44Entropy` (coin type 1237 only), `endowment:rpc` (pages, not other Snaps), and `snap_dialog`.
