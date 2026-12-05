# API

## createSigport

```ts
import { createSigport } from '@sigport/core';
const sigport = createSigport(options);
```

| Option | Type | Default |
|---|---|---|
| `adapters` | `Adapter[]` | required. `all()` gives every built-in one |
| `include` | `string[]` | keep only these ids |
| `exclude` | `string[]` | drop these ids |
| `app` | `{ name, url?, image? }` | `{ name: 'sigport', url: location.origin }` |
| `storage` | `StorageLike \| null` | `localStorage`; `null` remembers nothing |
| `namespace` | `string` | `'sigport'`, so accounts are kept at `sigport:accounts:v1` |
| `messages` | `Record<code, string>` | error sentences to override |
| `plan` | `(detected) => Plan` | `planSignIn` |
| `scope` | `PageScope` | `globalThis` |
| `waitMs` | `number` | `300`: how long wallets get to announce themselves |
| `relayTimeoutMs` | `number` | `4000`: how long each pairing relay gets to answer before the next is tried |
| `relaySuggestions` | `boolean \| RelaySuggestionOptions` | off. Suggest relays from relay monitors (NIP-66) where a relay is typed. See [Pairing relays](../guide/apps#pairing-relays) |
| `probeRelay` | `(url, timeoutMs, signal) => Promise<ms>` | opens a WebSocket. Replace it in tests |
| `onSignIn` | `(account) => void` | |
| `onSignOut` | `() => void` | |

Nothing touches the page until `detect()` runs, so a session is safe to create during server rendering.

### Session

| Member | Does |
|---|---|
| `getState()` | The current [state](#state) |
| `subscribe(listener)` | Calls `listener(state)` on every change; returns the unsubscribe |
| `detect()` | Reads the page once and plans the list; later calls return the first result |
| `recheck()` | Reads the page again |
| `choose(id)` | What a row does: one-click sign-in, or open the view or catalog |
| `openCatalog(id)` | Opens an adapter's list of apps |
| `back()` | Back to the list, stopping pairing. From the relays screen, back to its view, still pairing |
| `run(actionId, values)` | Runs an action of the open view |
| `startPairing()` | Checks the pairing relays in order, shows a code for the first that answers, and waits for the signer. Opening a view starts it unless its `pairing.auto` is `false` |
| `pairingRelays(id?)` | The relays the pairing uses: the person's own choice, else the adapter's |
| `pairingRelaysChanged(id?)` | Whether the person changed them |
| `openRelays()` | Opens the relays screen of the open view |
| `setPairingRelays(urls \| null)` | Uses and remembers these relays (at `<namespace>:pairing-relays:v1:<id>`), then makes a new code. `null` goes back to the adapter's |
| `checkRelay(url)` | `{ ok, ms? }`: whether a relay answers, and how fast |
| `suggestsRelays`, `suggestRelays(query, limit?)` | Whether suggestions are on; relays matching what was typed, from relay monitors. `[]` when off or unavailable |
| `signInWith(account)` | Signs in with an account made elsewhere |
| `resume(account)` | Signs in with a remembered account, unlocking it if needed |
| `signOut()` | Signs out; the account stays remembered |
| `forget(account)` | Drops a remembered account |
| `dismissError()` | Clears the error |
| `adapter(id)`, `viewOf(id)` | An adapter and its resolved view |
| `adapters`, `manager`, `app` | The adapters in use, applesauce's `AccountManager`, the app info |
| `destroy()` | Stops listening |

### State

| Field | Type |
|---|---|
| `status` | `'idle' \| 'detecting' \| 'ready'` |
| `plan` | `{ shown: PlannedOption[], others: PlannedOption[] } \| null` |
| `availability` | `Record<id, 'ready' \| 'missing' \| 'outdated' \| 'unsupported'>` |
| `installed` | `Record<id, string[]>`: catalog apps found in the page |
| `screen` | `{ name: 'list' } \| { name: 'view', adapter } \| { name: 'catalog', adapter } \| { name: 'relays', adapter } \| { name: 'unlock', adapter, account }` |
| `pairing` | `{ uri: string \| null, relay?, checks? } \| null`: `uri` is `null` while relays are checked and the code is made. `relay` is the relay the code names; `checks` is `{ url, status: 'waiting' \| 'checking' \| 'ok' \| 'failed', ms? }[]` |
| `busy` | `boolean` |
| `error` | `string \| null`, in plain words |
| `accounts` | remembered `IAccount[]`, throwaways excluded |
| `active` | `IAccount \| null` |

## all

```ts
import { all, BUILT_IN_IDS } from '@sigport/core/all';
all({ include?, exclude?, extension?, remote?, metamask?, passkey?, local?, guest? });
```

Returns the built-in adapters in kernl's order (`extension`, `remote`, `metamask`, `onekey`, `passkey`, `local`, `readonly`, `guest`), each with its options.

## defineAdapter

Returns the adapter you give it, typed. See [Writing an adapter](../adapters/writing).

## planSignIn

```ts
planSignIn(detected: { id, kind, availability, links? }[]): { shown, others }
```

The ranking, as a pure function.

## Presentation helpers

| Helper | Returns |
|---|---|
| `describeRows(sigport, state)` | `{ shown: Row[], others: Row[] }` ready to draw |
| `describeRow(sigport, option, state)` | One `Row` |
| `describeCatalog(sigport, id, state, { limit?, expanded? })` | An adapter's apps, installed ones first: `{ shown, hidden, more? }` |
| `describeAccount(account)` | `{ name, via }` |
| `describeError(reason, messages?)` | A sentence |

## Relays

| Export | Does |
|---|---|
| `relayAddress(text)` | `wss://host` from what was typed, or `null`. Only `wss://` (or `ws://` on localhost) |
| `shortRelay(url)` | The address without `wss://`, for display |
| `discoverRelays(options?, signal?)` | Relays from relay monitors (NIP-66). Never throws: `[]` when none answer |
| `matchRelays(list, query, limit?)` | The suggestions matching what was typed |
| `DEFAULT_RELAY_MONITORS` | `wss://relaypag.es`, `wss://relay.nostr.watch`, `wss://monitorlizard.nostr1.com` |

## Accounts

| Export | |
|---|---|
| `createAccounts({ storage, namespace, types })` | applesauce `AccountManager`, restored and saved |
| `SafeAccountManager` | refuses `nsec` and `seed-words` accounts |
| `PLAINTEXT_KEY_ACCOUNT_TYPES` | `['nsec', 'seed-words']` |
| `checkedWalletKey`, `checkedWalletEvent` | verify what a wallet returns |
| `WalletProviderSigner` | a signer over any NIP-07-shaped provider |

## Elements

| Export from `@sigport/elements` | |
|---|---|
| `SigportSignIn` | the panel class (registers nothing) |
| `SigportButton` | the button-and-dialog class |
| `DEFAULT_STRINGS` | every word the panel shows |
| `graphite` | the stylesheet |

`@sigport/elements/define` registers `<sigport-signin>` and `<sigport-button>` with every built-in adapter.

Attributes: `app-name`, `include`, `exclude`, `snap-id`, `relays`, `namespace`, `theme`, `bare`, `hide-footer`, `hide-apps` (bare for all, or adapter ids), `hide-chevrons`, `sides` (`all`, `disabled` or `none`), `paste-first`, `apps-limit` (a number, `auto` or `none`), `apps-more`, `manual-pairing`, `compact`, `relay-timeout`, `suggest-relays`, `relay-monitors`, `monitor-pubkeys`, `monitor-max-age`, `motion` (`auto`, `none` or `full`). Properties: `sigport`, `strings`, `animations`. Events: `sigport-signin` (`detail.account`), `sigport-signout`, `sigport-transition` (cancelable, before each animation). See [Motion](../guide/customize#motion). Slots: `account-<pubkey>`, an account's name. Parts: as in [Theming](../guide/customize#parts), plus `tile-<id>` per adapter and `row-<emphasis>`, `row-<id>`, `row-disabled`, `row-dashed`, `row-app`, `row-pairing` on rows.
