---
name: sigport-customize-components
description: Restyle, reword, extend or modify sigport's built-in <sigport-signin> and <sigport-button> components (theme tokens, dark mode, CSS parts, strings, catalog entries, adapter labels, or subclassing the element). Use when someone wants the sigport sign-in panel to match their brand, change copy, add or remove listed apps, or change its behavior.
---

# Customize sigport's components

Go from lightest to heaviest. Stop at the first step that does the job.

## 1. Theme tokens (CSS custom properties)

Every color, radius and font is a `--sigport-*` property on the element:

```css
sigport-signin, sigport-button {
  --sigport-accent: #2563eb;      /* top-row border, primary buttons, focus ring */
  --sigport-accent-ink: #fff;     /* text on accent */
  --sigport-radius: 16px;
  --sigport-font: 'Geist', system-ui, sans-serif;
  --sigport-mono: 'Geist Mono', monospace;
  --sigport-width: 30rem;
  /* also: --sigport-pad --sigport-lede-size --sigport-raised --sigport-bg --sigport-sunken --sigport-ink --sigport-muted
           --sigport-line --sigport-line-strong --sigport-top-bg --sigport-danger --sigport-ease */
}
```

- **Dark mode:** `theme="auto"` (the default) follows the system. `theme="dark"` or `theme="light"` forces one. To restyle dark mode, set the tokens under `sigport-signin[theme='dark']`.
- **No card chrome:** the `bare` attribute removes it, so the panel sits inside your own card or modal.
- **Hide "Secured by sigport":** `hide-footer`.
- **App lists:** `hide-apps` hides the extension and signer app lists; `hide-apps="extension"` hides only that adapter's (comma-separated ids). `apps-limit` is `auto` by default (as many as fit the window, at least two), a number (`apps-limit="3"`) or `none` (all). `apps-more="Show {count} more"` sets the button's words.
- **Matching an existing screen:** `hide-chevrons` drops row chevrons; `sides="disabled"` keeps the right-hand square only on unusable rows (`none` drops all); `paste-first` (with `manual-pairing`) puts the remote signer's paste field before its pairing code; `::part(tile-<id>)` colors one method's tile; `<span slot="account-<pubkey>">` names a remembered or signed-in account.
- **Tight spaces:** `compact` makes the remote signer view shorter (smaller code, copy beside the relay, visually hidden field labels).
- **Pairing code:** shown as soon as the remote signer opens, after its relays are checked (first that answers wins; `relay-timeout` in ms). On a phone, tapping the code opens the signer app. `manual-pairing` waits for a click instead.
- **Motion:** slides, height changes, in-place swaps and the button's dialog all animate, and none of them jump. `motion="none"` turns them off. `motion="auto"` (the default) follows the system's reduced-motion setting, and `motion="full"` always animates. `--sigport-duration` (`340ms`) retimes them, or set one kind with `--sigport-{slide,resize,swap,dialog}-{duration,ease}`. To replace or turn off one kind, set `element.animations = { slide: (context) => Animation, swap: false }`, or call `preventDefault()` on the `sigport-transition` event.
- **Pairing relays:** people change them from the `Change` button under the code; their choice is remembered. `suggest-relays` turns on NIP-66 suggestions; `relay-monitors`, `monitor-pubkeys` (comma separated) and `monitor-max-age="12h"` tune them. Suggestions fail silently.

## 2. CSS parts

For anything the tokens don't reach, style the parts:

```css
sigport-signin::part(row) { min-height: 56px; }
sigport-signin::part(title) { font-family: 'Fraunces', serif; }
```

The parts are `card`, `header`, `title`, `lede`, `row`, `tile`, `side`, `button`, `field`, `input`, `qr` and `error`, plus `tile-<id>` per adapter (`tile-extension`, `tile-remote`, …) and, on rows, `row-<emphasis>` (`row-top`, `row-likely`, `row-quiet`), `row-<id>`, `row-disabled`, `row-dashed`, `row-app`, `row-pairing`. `sigport-button` also has `dialog`.

## 3. Words

Set `element.strings = { title: 'Log in to Acme', lede: '…', others: 'More ways' }`, or pass the `strings` prop in the wrappers. The keys are in `DEFAULT_STRINGS` from `@sigport/elements`. Error sentences come from `createSigport({ messages: { 'denied:passkey-cancelled': '…' } })`.

## 4. Adapter labels, options and catalogs

Adapters carry their own label, note and app list. Pass options when you build them:

```ts
import { editApps, extensions, signers } from '@sigport/apps';
import { extension } from '@sigport/core/adapters/extension';
import { remote } from '@sigport/core/adapters/remote';
import { guest } from '@sigport/core/adapters/guest';

createSigport({
  adapters: [
    extension({ apps: [...extensions, { id: 'mine', name: 'My Signer', platforms: 'Chrome', href: 'https://…', link: 'download' }] }),
    remote({ apps: editApps(signers, { remove: ['keycast'] }), appsLimit: 3, autoPairing: true, relays: ['wss://relay.example'] }),
    guest({ label: 'Try the demo', note: 'Nothing is saved' }),
  ],
});
```

To change any field of any adapter, spread it: `{ ...passkey(), label: 'Face ID or fingerprint' }`.

## 5. Ordering

To replace the ranking, pass `createSigport({ plan: (detected) => ({ shown, others }) })`. `planSignIn` from `@sigport/core` is the default you can wrap.

## 6. Subclass or replace the element

`SigportSignIn` is a Lit element exported from `@sigport/elements`. Subclass it, then register it under your own tag:

```ts
import { SigportSignIn } from '@sigport/elements';
import { css } from 'lit';

class AcmeSignIn extends SigportSignIn {
  static override styles = [SigportSignIn.styles, css`.label { display: none; }`];
}
customElements.define('acme-signin', AcmeSignIn);
```

Importing from `@sigport/elements` (not `/define`) registers nothing and bundles no adapters. Set `.sigport` yourself.

If the markup itself has to change, build your own UI on the headless core instead (see the `sigport-headless-ui` skill).

## Working on sigport itself

- The panel lives in `packages/elements/src/signin.ts`, the tokens in `styles.ts`, and the copy in `strings.ts`.
- Run `pnpm --filter @sigport/elements test` to test, and `pnpm --filter @sigport/example-vanilla dev` to see it.
