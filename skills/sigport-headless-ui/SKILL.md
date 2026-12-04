---
name: sigport-headless-ui
description: Build a fully custom Nostr sign-in UI on sigport's headless core, keeping its detection, ranking, adapters and account handling but drawing your own markup. Use when someone wants their own design system, markup or components instead of sigport's built-in <sigport-signin>.
---

# Roll your own sign-in UI with sigport

`createSigport()` is a framework-free store. Read `getState()`, `subscribe()` to changes, and call its actions. The helpers in `@sigport/core` turn its state into ready-to-draw rows.

## Bind the state

| Stack | Binding |
|---|---|
| React | `const state = useSigport(sigport)` (`@sigport/react`) |
| Vue | `const state = useSigport(sigport)`, a shallow ref (`@sigport/vue`) |
| Svelte | `const session = sigportStore(sigport)`, then `$session` (not `state`: `$state` is a Svelte 5 rune) (`@sigport/svelte`) |
| Solid | `const state = useSigport(sigport)`, an accessor (`@sigport/solid`) |
| Anything | `sigport.subscribe(render); render(sigport.getState())` |

Call `sigport.detect()` once on mount. It reads the page and never prompts.

## The state

```ts
state.status        // 'idle' | 'detecting' | 'ready'
state.plan          // { shown, others }, the ranked rows
state.screen        // { name: 'list' } | { name: 'view', adapter } | { name: 'catalog', adapter } | { name: 'unlock', adapter, account }
state.pairing       // { uri: null } while the code is made, then { uri } to draw as a QR; null when not pairing
state.busy, state.error   // error is already plain words
state.accounts      // remembered accounts (no throwaways)
state.active        // the signed-in IAccount, or null
state.installed     // catalog app ids found in the page, per adapter
```

## Draw the list

```ts
import { describeRows, describeCatalog, describeAccount } from '@sigport/core';

const { shown, others } = describeRows(sigport, state);
for (const row of shown) {
  // row.label, row.note, row.icon (24×24 stroke paths) | row.logo
  // row.emphasis: 'top' | 'likely' | 'quiet'
  // row.enabled, row.opens (draw a chevron), row.dashed
  // row.side?: { kind: 'catalog' } | { kind: 'info' | 'download' | 'open', href }
  button.onclick = () => sigport.choose(row.id);
  if (row.side?.kind === 'catalog') square.onclick = () => sigport.openCatalog(row.id);
}
```

## Draw the other screens

- `screen.name === 'view'`: `const view = sigport.viewOf(screen.adapter)`.
  - Draw `view.fields` as inputs.
  - Draw `view.actions` as buttons that call `sigport.run(action.id, values)`.
  - If there is `view.pairing`, opening the view starts it (unless `view.pairing.auto === false`: then a button calls `sigport.startPairing()`). Render `state.pairing.uri` as a QR code (for example with `uqr`) once it is not `null`.
- `screen.name === 'catalog'`: `describeCatalog(sigport, screen.adapter, state, { limit, expanded })` gives `{ shown, hidden, more }`. Apps have `name`, `platforms`, `href`, `link` and `installed`; draw `hidden` behind a `Show more` button.
- `screen.name === 'unlock'`: `sigport.adapter(screen.adapter).unlock.view(account)`. Run its actions with `sigport.run(...)`.
- Back from any screen: `sigport.back()`. This also stops pairing.
- Remembered accounts: `describeAccount(account)` gives `{ name, via }`. Use `sigport.resume(account)` to sign in and `sigport.forget(account)` to forget.
- Signed in: `sigport.signOut()`.

## Even lower: no store

`planSignIn(detected)` is a pure function. Run each adapter's `detect()` yourself, and call `adapter.connect()` or `view.actions[i].run()` directly.

## Keep these behaviors

- Rows don't move after first paint: detect once before drawing the list.
- A passkey prompt must come from the person's click. Call `choose`, `run` and `resume` from click handlers.
- Show `state.error` in a `role="alert"` region.
- Rows are real `<button>`s. Squares are `<a target="_blank">` (links) or `<button>` (catalog). Touch targets are at least 44px.
