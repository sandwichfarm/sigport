---
name: sigport-create-adapter
description: Write a new sigport adapter, a new way to sign in to a Nostr app (a wallet, hardware signer, NIP-55 Android signer, custom bunker, or OAuth-style key service). Use when someone wants to support a signing method sigport does not ship, or asks how sigport adapters work.
---

# Create a sigport adapter

An adapter is one plain object, built with `defineAdapter()`. sigport's UI draws everything from that object, so a new adapter works in every framework with no UI code.

## Where it goes

To contribute it to sigport, create `packages/core/src/adapters/<id>/index.ts`. The build picks up every folder in `adapters/` automatically, and it is importable as `@sigport/core/adapters/<id>`. Add it to `src/all.ts` if it should be part of `all()`.

In your own app, put it in any file. Adapters need nothing from sigport except types.

## The shape

```ts
import { defineAdapter } from '@sigport/core';

export const myWallet = (options: { appKey?: string } = {}) =>
  defineAdapter({
    id: 'my-wallet',                 // used by include/exclude
    kind: 'wallet',                  // how the list ranks it (see below)
    label: 'My Wallet',
    note: 'Key from your wallet',    // row subtitle
    logo: 'https://…/logo.svg',      // or icon: ['M4 4h16v16H4z'] (24×24 stroke paths)
    links: { info: 'https://…/docs', download: 'https://…/download' },
    notes: { missing: 'Not installed', unsupported: "Can't sign here" },

    // Is it usable here? Never prompt. 'ready' | 'missing' | 'outdated' | 'unsupported'.
    detect: ({ scope }) => (scope.myWallet?.nostr ? 'ready' : 'missing'),

    // One click: return an applesauce IAccount.
    connect: async ({ scope, app }) => MyWalletAccount.connect(scope),

    // So remembered accounts come back after a reload.
    accounts: [MyWalletAccount],
  });
```

## Kinds: where the row lands

The planner ranks rows by `kind`, never by `id`:

- `extension`: always listed. When usable, it leads the list. When absent, it is shown disabled.
- `wallet`: a wallet the page detected. Wallets lead when there is no extension.
- `remote`: a signer on another device.
- `passkey`: leads for newcomers.
- `create`: makes a new key here.
- `readonly`: watches an account without signing.
- `look`: a throwaway key.

An adapter whose `detect` does not return `ready` moves behind "Other sign-in options", with a link to `links.download` (if missing or outdated) or to `links.info` (if unsupported). The one exception is the `extension` kind: it stays in the list and opens its catalog.

## Forms and pairing codes: `view`

When one click is not enough, describe a view. The UI draws fields, buttons and a QR code:

```ts
view: (app) => ({
  title: 'My signer',
  lede: 'Paste the token your signer shows.',
  fields: [{ name: 'token', label: 'Token', mono: true, placeholder: 'tok_…' }],
  actions: [{
    id: 'connect', label: 'Connect', primary: true, needs: ['token'],
    run: async ({ values, signal }) => MyAccount.fromToken(values.token!, { signal }),
  }],
  // optional: show a QR and wait for the signer
  pairing: {
    label: 'Show a pairing code',
    start: async ({ signal, app }) => {
      const session = await openSession(app);
      return { uri: session.uri, account: session.waitForAccount(signal) };
    },
  },
  note: 'Small print under the form.',
}),
```

- Rows that have a `view` and no `connect` show a chevron and slide to the view.
- An action may set `fields: ['name']` to draw only those fields with its button.
- `run` returns an account to sign in with it, or nothing to stay on the view.

## Catalog: the "get one" list

`catalog: CatalogApp[]` lists apps that provide the method (`catalogLimit` and `catalogMore` set how many show before `Show more`). Lists for everyone belong as JSON in `packages/apps`. Each entry has `id`, `name`, `platforms`, `href`, `link: 'download' | 'open'`, and optionally `logo` and `detect: { global: 'name' }` (installed when `window[name]` is set). With a catalog:

- A usable one-click row gets an ⓘ square that slides to the list.
- A missing row opens the list.
- A view lists the apps under its form.

## Remembered accounts and unlocking

- `accounts`: the account classes, as static `type` plus `fromJSON`, so they restore from storage.
- `unlock`: `{ needs(account), run?(account, ctx), view?(account) }`. Use `run` for a prompt (it must be called from a click), and `view` for a password form.

## Errors

Throw `new Error('reason:detail')`, where the reason is `denied`, `unavailable` or `invalid`. Add plain words for your codes with `createSigport({ messages: { 'denied:my-wallet-locked': 'Unlock My Wallet first.' } })`. Any other message is shown as written.

## Rules

- `detect` must not prompt or open popups. It gets `waitMs` (300 by default) for async checks.
- Never persist a plaintext key. `nsec` and `seed-words` account types are refused.
- Check what a wallet returns. `checkedWalletKey` and `checkedWalletEvent` from `@sigport/core` verify keys and signatures.
- Touch `window` only inside functions, never at import time, so the adapter is safe during server rendering.

## Test it

```ts
const sigport = createSigport({ adapters: [myWallet()], storage: null, scope: { myWallet: fake } as never });
expect((await sigport.detect()).shown[0]).toMatchObject({ id: 'my-wallet', emphasis: 'top' });
await sigport.choose('my-wallet');
expect(sigport.getState().active?.pubkey).toBe(expectedPubkey);
```
