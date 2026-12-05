# Apps and pairing

The browser extension and remote signer views list apps people can get: extensions such as Alby, and signer apps such as Amber. This page covers which apps they list, how many show at once, and when the remote signer's pairing code appears.

## Where the lists live

The lists are plain JSON in their own package, [`@sigport/apps`](https://github.com/sigport/sigport/tree/main/packages/apps):

```
packages/apps/
├── extensions.json   browser extensions (NIP-07)
└── signers.json      signer apps (NIP-46)
```

Each entry looks like this:

```json
{ "id": "amber", "name": "Amber", "platforms": "Android", "href": "https://github.com/greenart7c3/Amber/releases", "link": "download" }
```

| Field | Required | |
|---|---|---|
| `id` | yes | Stable id |
| `name` | yes | Shown name |
| `platforms` | yes | Where it runs, shown under the name |
| `href` | yes | Where to get it, or open it |
| `link` | yes | `download` or `open`: the square's icon |
| `logo` | | An image URL for its tile. Without one, the tile shows its first letter |
| `detect` | | `{ "global": "alby" }`: it is installed when `window.alby` is set. It is then listed first, marked ready |

To add or remove an app for everyone, edit the JSON and open a pull request.

### Pinning the lists

`@sigport/core` depends on `@sigport/apps` with a `^1` range. The lists get their own releases, so a new extension reaches you without a new sigport. To hold a list still, pin the package:

```json
{ "dependencies": { "@sigport/apps": "1.0.0" } }
```

With npm, pnpm or Yarn, an `overrides` (or `resolutions`) entry pins it for `@sigport/core` too. Or import a list and pass it yourself, as shown below. Then the version you installed is the one you get.

## Changing the lists in your app

Every adapter that lists apps takes `apps`:

```ts
import { extensions, signers, editApps } from '@sigport/apps';
import { all } from '@sigport/core/all';

all({
  // A function of the defaults: drop one, add one.
  extension: { apps: (list) => editApps(list, { remove: ['flamingo'], add: [{ id: 'mine', name: 'My Signer', platforms: 'Chrome', href: 'https://example.com', link: 'download' }] }) },
  // A list, used as it is.
  remote: { apps: editApps(signers, { only: ['amber', 'primal', 'nsec-app'] }) },
});
```

`editApps(list, { remove, add, only })` drops ids, adds apps (or replaces the one with the same id), or keeps only some ids in that order.

## Showing the lists

| Adapter option | Attribute | |
|---|---|---|
| `apps: false` | `hide-apps`, or `hide-apps="extension"` for one adapter | No apps section. A missing extension no longer opens a list; it is disabled, with a square linking to NIP-07 |
| `appsLimit: 'auto'` | `apps-limit="auto"` | The default. As many as fit in the window, at least two, then a `Show more` button |
| `appsLimit: 3` | `apps-limit="3"` | List three, then `Show more`. An installed app is always listed |
| `appsLimit: 'none'` | `apps-limit="none"` | List them all |
| `appsMore: 'All {count} apps'` | `apps-more="All {count} apps"` | The button's words. `{count}` is the number hidden |

```html
<sigport-signin apps-limit="3" apps-more="Show {count} more apps"></sigport-signin>
```

```ts
all({ remote: { appsLimit: 3 }, extension: { apps: false } });
```

With `auto`, the panel measures how far the card runs past the bottom of the window and hides apps until it fits. It only shrinks while a screen is open, and measures again after a resize or on the next screen. Once someone presses `Show more`, the list stays open. A card that starts low on the page is measured as if scrolled near the top. For a tight space, `compact` also shortens the remote signer view.

The attributes apply to every adapter that lists apps. The options set one adapter at a time. The button's default words are the `moreApps` string (`Show {count} more`), which you can replace through `strings`.

In your own UI, `describeCatalog(sigport, id, state, { limit, expanded })` returns `{ shown, hidden, more }`, so you can draw the same button. `auto` needs a layout to measure, so work out the number yourself and pass it as `limit`.

## The pairing code

Opening the remote signer checks its relays, then shows its QR code, and the panel waits for the signer while the person can still paste a `bunker://` code instead.

The code is also a link. On a phone, tapping it opens the signer app with the code (`nostrconnect://`). If nothing opens after a moment, the panel says so and points to the signer apps, or to copying the code.

To show a `Show a pairing code` button first, and make the code only when it is clicked:

| Adapter option | Attribute |
|---|---|
| `remote({ autoPairing: false })` | `manual-pairing` |

An adapter of your own decides with `pairing.auto` in its view (default `true`).

While relays are checked and the code is made, `state.pairing` is `{ uri: null, checks }`. Once it is ready, `state.pairing.uri` is the code to draw and `state.pairing.relay` the relay it names. Going back, or signing in another way, stops the wait.

## Pairing relays

The code tells the signer which relay to answer on. sigport tries the relays in order and shows the code only once one answers, so nobody scans a code no signer can reach:

```ts
all({ remote: { relays: ['wss://relay.nsec.app', 'wss://relay.damus.io', 'wss://nos.lol'] } });
```

```html
<sigport-signin relays="wss://relay.nsec.app,wss://nos.lol" relay-timeout="3000"></sigport-signin>
```

- A relay that does not answer within `relay-timeout` (4000 ms by default) is skipped.
- If none answers, no code is shown. The panel says so, with `Try again` and `Change relays`.
- If the relay drops while the code is shown and stays down for `dropAfterMs` (5000 ms), a new code is made on the next relay. That happens once through the list, never back to a relay that already failed.

Under the code, `via relay.nsec.app · Change` opens the relays screen. There, people reorder relays (with the arrow buttons, or by dragging), remove them, and add their own. A relay is checked before it is added, and `Use these relays` makes a new code. Their list is remembered per adapter at `<namespace>:pairing-relays:v1:<id>`, and `Reset` goes back to yours. With `storage: null`, nothing is remembered.

An adapter of your own gets the same by listing `relays` in its `pairing`. Its `start` is then called with the `relay` that answered, and may return `lost`, a promise that resolves if that relay goes away.

### Relay suggestions (NIP-66)

Relay monitors publish what they find about relays ([NIP-66](https://github.com/nostr-protocol/nips/blob/master/66.md), kind `30166`). Turn suggestions on, and typing a relay lists matching ones:

```html
<sigport-signin suggest-relays monitor-max-age="12h"></sigport-signin>
```

```ts
createSigport({
  adapters: all(),
  relaySuggestions: {
    monitors: ['wss://relaypag.es', 'wss://relay.nostr.watch', 'wss://monitorlizard.nostr1.com'],
    authors: ['<monitor pubkey hex>'],
    maxAge: '12h',
  },
});
```

| Option | Attribute | Default |
|---|---|---|
| `monitors` | `relay-monitors` (comma separated) | `DEFAULT_RELAY_MONITORS`: relaypag.es, relay.nostr.watch, monitorlizard.nostr1.com |
| `authors` | `monitor-pubkeys` (comma separated) | any monitor. Set it to trust only some |
| `maxAge` | `monitor-max-age` | `12h`. Older reports are ignored. Milliseconds or `30m`, `12h`, `2d` |
| `timeoutMs` | | `5000` |

The monitors are asked once per session, the first time someone types a relay. Only signed, recent reports count. Relays that are not on the clearnet, or that require payment or auth, are left out. Each suggestion shows how many monitors saw the relay, when it was last checked, and its round trip. NIP-66 reports carry no uptime figure, so none is shown. If no monitor answers, or none has recent data, there are simply no suggestions, with no error shown.
