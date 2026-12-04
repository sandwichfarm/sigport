# Allowlisting @sigport/nostr-snap

Release MetaMask installs a Snap with protected permissions only once MetaMask has reviewed it and listed that exact version in [MetaMask/snaps-registry](https://github.com/MetaMask/snaps-registry). This Snap uses two protected permissions: `snap_getBip44Entropy` and `endowment:rpc`. Until a version is listed, the Snap runs only in MetaMask Flask.

This folder holds everything the submission needs:

| File | What it is |
| --- | --- |
| [`issue.md`](issue.md) | The `[New Snap]` issue for MetaMask/snaps-registry, from its issue template |
| [`pr.md`](pr.md) | The pull request body |
| [`snaps-registry.patch`](snaps-registry.patch) | The registry entry, as a patch to `src/registry.json` (made against `4492926`) |
| [`registry-entry.json`](registry-entry.json) | The same entry on its own |
| [`images/`](images/) | Its three screenshots (960×540), copied to `src/images/@sigport/nostr-snap/` in the registry |
| [`directory-form.md`](directory-form.md) | Answers for MetaMask's Snaps Directory form |

## Checked so far

- **Registry tests:** the entry passes the registry's own test suite (`yarn jest`, 11 tests) on `4492926`, in `node:22`.
- **Not yet checked:** `yarn verify-snaps --diff` downloads the package from npm, so it can only run after publishing.
- **Flask:** the Snap installs and signs in MetaMask Flask 13.59.0.
- **Release MetaMask:** not tried. Release MetaMask refuses Snaps that aren't allowlisted, so it can't be tested before listing.

## Blockers, in order

1. **MetaMask has paused submissions.** On 30 November 2026, MetaMask paused new Snap submissions from third-party developers ([notice](https://docs.metamask.io/snaps/how-to/get-allowlisted/), [docs change](https://github.com/MetaMask/metamask-docs/pull/3090)). Snaps already listed keep working. Watch that page and the [Builder Hub](https://builder.metamask.com) for the reopening.
2. **Publish to npm.** `@sigport/nostr-snap` is not on npm yet. The registry checksum must match the published package.
3. **A third-party audit.** `snap_getBip44Entropy` is a key-management permission, so MetaMask requires an audit by an [approved auditor](https://github.com/MetaMask/snaps/wiki/Audits):
   - **Scope:** `packages/snap/src`, plus the key handling it relies on: `@metamask/key-tree` derivation and nostr-tools' `pure`, `nip04` and `nip44` modules.
   - **Two commits:** keep the audited commit and the commit with the fixes. MetaMask asks for both.
   - **Findings:** medium-severity and higher findings must be fixed.
   - **Report:** must be public, and is linked from the issue and from `metadata.audits` in the entry.
4. **A Snapper scan:** done. [Snapper](https://github.com/sayfer-io/Snapper) at `66ea315`, run on `packages/snap` on 4 December 2026, reports two findings, both risk 1. Each one is the property name `created_at`. NIP-01 defines that field, so it stays as it is. Rerun Snapper before submitting. The npm build of Snapper doesn't install (it ships a `workspace:` dependency), so build it from source, in a container:
   ```sh
   docker run --rm -v "$PWD/packages/snap:/snap:ro" node:22 bash -c \
     "git clone -q --depth 1 https://github.com/sayfer-io/Snapper.git /s && cd /s && npm install && npm run build && node dist/main.js -p /snap"
   ```
   `pnpm --filter @sigport/nostr-snap check` covers the rest of MetaMask's hygiene list:
   - matching versions and package names
   - no `console` calls and no to-do comments
   - no `Math.random`
   - only the documented permissions
   - an SVG icon
   - `proposedName` without "MetaMask" or "Snap"

## Steps, once submissions reopen

1. **Release** `0.1.0` to npm (see the package README, under *Releasing*). If anything changed since this folder was written, rebuild. Then copy the new `source.shasum` from `snap.manifest.json` into `registry-entry.json`, the patch and `issue.md`.
2. **Confirm the published package:**
   - **Tarball:** `npm pack @sigport/nostr-snap@0.1.0`. The manifest's `shasum` must equal the entry's `checksum`.
   - **Flask:** `SNAP=npm:@sigport/nostr-snap pnpm --filter @sigport/nostr-snap e2e <Flask>`.
   - **Screenshots:** retake them with `SHOTS=<dir>` so they show the npm Snap id instead of `localhost:8080`. Resize them to 960×540.
3. **Audit,** then add the report to the entry:
   ```json
   "audits": [{ "auditor": "<auditor>", "report": "<public URL>" }]
   ```
4. **Open the issue** on MetaMask/snaps-registry with [`issue.md`](issue.md), using the "New Snap" template.
5. **Open the pull request** with [`pr.md`](pr.md):
   1. Fork MetaMask/snaps-registry.
   2. Run `git apply` with `snaps-registry.patch`, or add `registry-entry.json` at the end of `verifiedSnaps` by hand.
   3. Copy `images/*.png` to `src/images/@sigport/nostr-snap/`.
   4. Run `yarn install`, `yarn test` and `yarn verify-snaps --diff`. The last one downloads the npm package and checks its checksum.
6. **Fill in the directory form** if MetaMask still asks for it: https://go.metamask.io/snaps-directory-request, with [`directory-form.md`](directory-form.md).
7. **Turn it on in sigport:** once release MetaMask installs it, document `npm:@sigport/nostr-snap` as ready to use in production.

Every later version needs its own registry entry (a new key under `versions`), an `[Update Snap]` issue, and a re-audit if key handling changed.
