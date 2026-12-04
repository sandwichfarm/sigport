Title: Add sigport Nostr Signer

Closes #<issue number>.

Adds `npm:@sigport/snap` 0.1.0, with checksum `Kgu8VMC4NjKJO8iuzMg7C+d3YJxGC2H3BbY6DXtZnu0=`, and three screenshots. The Snap holds a Nostr key derived from the Secret Recovery Phrase at the NIP-06 path (`snap_getBip44Entropy`, coin type 1237 only). It answers connected pages (`endowment:rpc`, `dapps: true`, `snaps: false`) with the method shapes of Nostr browser extensions (NIP-07). Every signature is confirmed in a `snap_dialog` that names the site, the event's kind and its content.

- **Audit:** <auditor>, <public report URL>. The audited commit is <sha>; fixes are in <sha>.
- **Source:** https://github.com/sigport/sigport/tree/main/packages/snap
- **Package:** https://www.npmjs.com/package/@sigport/snap
- **Checks:** the diff adds one `verifiedSnaps` entry and three images. `yarn test` and `yarn verify-snaps --diff` pass locally against the published package.
