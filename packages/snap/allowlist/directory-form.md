# Snaps Directory form answers

For https://go.metamask.io/snaps-directory-request. The fields follow MetaMask's "Get allowlisted" page as of December 2026; check the form again before filling it in.

| Field | Answer |
| --- | --- |
| Snap name | sigport Nostr Signer (matches `proposedName`) |
| Builder name | sigport |
| Builder URL | https://sigport.dev/ |
| Website | https://sigport.dev/docs/guide/metamask-snap |
| Short description | Sign in to Nostr apps with a key derived from your wallet's recovery phrase. |
| Long description | The `description` in [`registry-entry.json`](registry-entry.json), as plain text |
| GitHub repository | https://github.com/sigport/sigport/tree/main/packages/snap |
| npm package | https://www.npmjs.com/package/@sigport/nostr-snap |
| Version | 0.1.0 (matches `package.json` and `snap.manifest.json`) |
| Auditor and report | *after the audit* |
| Escalation contact | *a person's email address; not written in the repository* |
| Other support | https://github.com/sigport/sigport/issues |
| Images | [`images/`](images/): connecting, installing, signing |
| Demo video | Record `pnpm --filter @sigport/nostr-snap e2e <Flask>` with `HEADED=1` and `SNAP=npm:@sigport/nostr-snap`, or sign in to an app built on sigport |
