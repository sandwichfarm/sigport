---
name: sigport-implement
description: Add Nostr sign-in to a web app with sigport, in any framework (React, Vue, Svelte, Solid, Angular, plain HTML). Use when someone wants users to log in with a Nostr browser extension (NIP-07), remote signer or bunker (NIP-46), passkey, MetaMask Snap, OKX or OneKey wallet, a local key, read-only, or a guest key, or asks to "add nostr login".
---

# Add sigport to an app

sigport has three layers. Pick the highest one that fits:

1. **Components:** `<sigport-signin>` / `<sigport-button>`, or the framework wrappers. A few lines.
2. **Headless + your UI:** `createSigport()` plus a reactive binding. See the `sigport-headless-ui` skill.
3. **Core only:** adapters and `planSignIn()`, with no state store at all.

## 1. Install

| Stack | Install |
|---|---|
| Plain HTML, Angular, Lit, Astro, anything | `npm i @sigport/elements` |
| React | `npm i @sigport/react` |
| Vue | `npm i @sigport/vue` |
| Svelte | `npm i @sigport/svelte` |
| Solid | `npm i @sigport/solid` |

All framework packages depend on `@sigport/core` and `@sigport/elements`.

## 2. Drop in the component

Plain HTML (or any framework that renders custom elements):

```html
<script type="module">
  import '@sigport/elements/define';
  document.querySelector('sigport-signin').addEventListener('sigport-signin', async (event) => {
    const account = event.detail.account; // applesauce IAccount
    console.log(account.pubkey, await account.signEvent({ kind: 1, content: 'hi', tags: [], created_at: Math.floor(Date.now() / 1000) }));
  });
</script>
<sigport-signin app-name="My app"></sigport-signin>
<!-- or a button that opens it in a dialog -->
<sigport-button app-name="My app"></sigport-button>
```

React:

```tsx
import { SignIn, SignInButton } from '@sigport/react';
<SignIn appName="My app" onSignIn={(account) => setUser(account)} />
```

Vue: `<SignIn app-name="My app" @signin="onSignIn" />` from `@sigport/vue`.
Svelte: `<SignIn appName="My app" onsignin={(a) => (user = a)} />` from `@sigport/svelte`.
Solid: `<SignIn appName="My app" onSignIn={setUser} />` from `@sigport/solid`.
Angular: import `@sigport/elements/define` in `main.ts`, add `CUSTOM_ELEMENTS_SCHEMA`, use `<sigport-signin (sigport-signin)="onSignIn($event)">`.

## 3. Choose the sign-in methods

The built-in adapter ids are `extension`, `remote`, `metamask`, `onekey`, `passkey`, `local`, `readonly` and `guest`.

- **All, minus some:** use the attribute `exclude="metamask,onekey"`, or `all({ exclude: ['metamask', 'onekey'] })` in code.
- **Exactly these:** use the attribute `include="extension,remote,passkey"`, or list the adapters yourself:

```ts
import { createSigport } from '@sigport/core';
import { extension } from '@sigport/core/adapters/extension';
import { remote } from '@sigport/core/adapters/remote';
import { passkey } from '@sigport/core/adapters/passkey';

const sigport = createSigport({ adapters: [extension(), remote(), passkey()], app: { name: 'My app' } });
```

Then pass it to the component: `element.sigport = sigport`, or `<SignIn sigport={sigport} />`, or the provider (`SigportProvider` / `provideSigport` / `SigportContext.Provider`).

Importing adapters one by one keeps the rest out of the bundle. `@sigport/elements/define` pulls in every adapter.

## 4. Options that matter

- `app: { name, url, image }`: how the app introduces itself to remote signers.
- `metamask({ snapId })`: MetaMask needs a Snap that holds Nostr keys. Without one, it is listed as "Not ready yet". The attribute is `snap-id`.
- `remote({ relays, pool })`: the pairing relays, and an applesauce `RelayPool` to share.
- `passkey({ salt, info, rpName })`: these settings derive the key. Changing them changes every user's key, so set them once and never change them.
- `storage` / `namespace`: accounts are remembered in `localStorage` under `sigport:accounts:v1`. Pass `storage: null` to remember nothing.
- `onSignIn(account)` / `onSignOut()`.

## 5. Use the account

`state.active` (or the event's `detail.account`) is an applesauce `IAccount`:

- `account.pubkey`
- `account.signEvent(template)`
- `account.nip44.encrypt(pubkey, text)`

sigport never stores a plaintext key. Local keys are NIP-49 encrypted, and guest keys live only in memory.

## Checklist

- [ ] The component, or `createSigport` plus your UI, renders on the page.
- [ ] Only the intended methods show (`include`/`exclude`).
- [ ] `onSignIn` (or the `sigport-signin` event) stores the account where the app needs it.
- [ ] Sign out calls `sigport.signOut()`.
- [ ] In SSR frameworks, import `@sigport/elements/define` on the client only. The wrappers already do.
