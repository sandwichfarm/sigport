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
| `apps: false` | `hide-apps` | No apps section. A missing extension no longer opens a list; its row links to the download instead |
| `appsLimit: 3` | `apps-limit="3"` | List three, then a `Show more` button. An installed app is always listed |
| `appsMore: 'All {count} apps'` | `apps-more="All {count} apps"` | The button's words. `{count}` is the number hidden |

```html
<sigport-signin apps-limit="3" apps-more="Show {count} more apps"></sigport-signin>
```

```ts
all({ remote: { appsLimit: 3 }, extension: { apps: false } });
```

The attributes apply to every adapter that lists apps. The options set one adapter at a time. The button's default words are the `moreApps` string (`Show {count} more`), which you can replace through `strings`.

In your own UI, `describeCatalog(sigport, id, state, { limit, expanded })` returns `{ shown, hidden, more }`, so you can draw the same button.

## The pairing code

Opening the remote signer shows its QR code straight away, and the panel waits for the signer while the person can still paste a `bunker://` code instead.

To show a `Show a pairing code` button first, and make the code only when it is clicked:

| Adapter option | Attribute |
|---|---|
| `remote({ autoPairing: false })` | `manual-pairing` |

An adapter of your own decides with `pairing.auto` in its view (default `true`).

While the code is being made, `state.pairing` is `{ uri: null }`. Once it is ready, `state.pairing.uri` is the code to draw. Going back, or signing in another way, stops the wait.
