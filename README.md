<div align="center">

<img src="docs/public/favicon.svg" width="56" height="56" alt="" />

# sigport

Nostr sign-in for any web app. Browser extensions, remote signers, passkeys and wallets behind one adapter interface.

[![License](https://img.shields.io/github/license/sigport/sigport?style=for-the-badge)](https://github.com/sigport/sigport/blob/main/LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/sigport/sigport/ci.yml?style=for-the-badge&label=CI)](https://github.com/sigport/sigport/actions)
[![Stars](https://img.shields.io/github/stars/sigport/sigport?style=for-the-badge)](https://github.com/sigport/sigport/stargazers)

[Website](https://sigport.dev/) · [Docs](https://sigport.dev/docs/) · [Write an adapter](https://sigport.dev/docs/adapters/writing) · [Agent skills](#agent-skills)

</div>

<p align="center">
  <img src=".github/assets/panel-light.png" width="360" alt="The sigport sign-in panel: a browser extension row on top, then remote signer, passkey, local identity, read-only and guest rows" />
  <img src=".github/assets/panel-extensions.png" width="360" alt="The browser extensions view: Alby marked ready, then nos2x, nos2x-fox, Keys.band, Soapbox Signer, Flamingo and Nostash with download buttons" />
</p>

## What is this?

sigport is a sign-in panel for Nostr apps, and the logic underneath it. It reads the page without prompting, ranks the ways to sign in for the person in front of it, and hands your app an account that signs.

It started as the sign-in in [kernl](https://github.com/kernlize/web). sigport takes it out of kernl, keeps it working the same way, and gives it a neutral look so any project can use it.

- **Nine ways in.** Browser extensions (NIP-07), remote signers (NIP-46, by QR code or `bunker://`), passkeys, MetaMask through a Snap, OKX Wallet, OneKey, a password-encrypted local key, read-only, and a throwaway guest key.
- **Use as much as you want.** At one end, import a component and write a few lines. At the other, keep the detection, ranking and adapters, and draw every pixel yourself.
- **Offer exactly what you want.** Include all and exclude some, or name the ones you want.
- **One folder per adapter.** Each sign-in method is a plain object in its own folder. Adding one means adding a folder, and it works in every framework without UI code.
- **Any framework.** Web components, with wrappers for React, Vue, Svelte and Solid. Angular and plain HTML use the elements directly.

## Quick start

> [!NOTE]
> The packages are not on npm yet. Until the first release, build them from this repository (see [Contributing](#contributing)).

### Drop in the panel

```sh
npm i @sigport/elements
```

```html
<script type="module">
  import '@sigport/elements/define';

  document.querySelector('sigport-signin').addEventListener('sigport-signin', (event) => {
    const account = event.detail.account; // account.pubkey, account.signEvent(…)
  });
</script>

<sigport-signin app-name="My app"></sigport-signin>
```

Prefer a button that opens it in a dialog? Use `<sigport-button app-name="My app"></sigport-button>`.

### In your framework

```tsx
// React: npm i @sigport/react
import { SignIn } from '@sigport/react';

<SignIn appName="My app" exclude="okx,onekey" onSignIn={(account) => setUser(account)} />;
```

Vue, Svelte, Solid and Angular are the same component under their own conventions. See [Frameworks](https://sigport.dev/docs/guide/frameworks).

### With your own UI

```ts
import { createSigport, describeRows } from '@sigport/core';
import { all } from '@sigport/core/all';

const sigport = createSigport({ adapters: all(), app: { name: 'My app' } });
await sigport.detect();

sigport.subscribe((state) => {
  const { shown } = describeRows(sigport, state); // label, note, icon, emphasis, side square…
  render(shown, (id) => sigport.choose(id));
});
```

React, Vue, Svelte and Solid each get a native binding for this (`useSigport`, `sigportStore`). See [Your own UI](https://sigport.dev/docs/guide/headless).

## Choosing sign-in methods

```ts
import { all } from '@sigport/core/all';
import { extension } from '@sigport/core/adapters/extension';
import { remote } from '@sigport/core/adapters/remote';
import { passkey } from '@sigport/core/adapters/passkey';

all();                                     // every method
all({ exclude: ['okx', 'onekey'] });       // all, minus some
[extension(), remote(), passkey()];        // only these
```

With the elements, use attributes instead: `exclude="okx,onekey"` or `include="extension,remote,passkey"`.

The extension and signer app lists are JSON files in [`@sigport/apps`](packages/apps). Hide them (`hide-apps`), or edit them per app with `apps`. By default the panel lists as many as fit in the window (`apps-limit="auto"`) and puts the rest behind "Show more"; a number fixes the count. The remote signer checks its relays, then shows its QR code as soon as it opens; on a phone, tapping the code opens the signer app. People can change the relays, with optional suggestions from relay monitors (`suggest-relays`, NIP-66). See [Apps and pairing](https://sigport.dev/docs/guide/apps).

To keep the other adapters out of your bundle, pass the session to the panel yourself and register the elements from `@sigport/elements`, not `@sigport/elements/define` (which imports them all). [Choosing sign-in methods](https://sigport.dev/docs/guide/choosing-methods#only-the-ones-you-name) shows how.

| Adapter | Signs in with | Kind |
|---|---|---|
| `extension` | A browser extension (NIP-07): Alby, nos2x, Keys.band… | extension |
| `remote` | A signer on another device (NIP-46): Amber, Primal, Nsec.app… | remote |
| `metamask` | MetaMask, through a Snap that holds a Nostr key | wallet |
| `onekey` | The OneKey wallet | wallet |
| `okx` | OKX Wallet | wallet |
| `passkey` | The device's screen lock (WebAuthn PRF) | passkey |
| `local` | A new key, encrypted with a password (NIP-49) | create |
| `readonly` | Anyone's public key; signs nothing | readonly |
| `guest` | A throwaway key, gone when the tab closes | look |

The list is ordered by what the page offers. An installed extension leads, followed by the remote signer and any detected wallets. With a wallet and no extension, the wallets lead. A newcomer is offered a passkey first. Anything that can't work here moves behind "Other sign-in options", with a link to get it.

## Writing an adapter

Every adapter is a folder in `packages/core/src/adapters/`:

```
packages/core/src/adapters/
├── _shared/      helpers, not an adapter
├── extension/    index.ts
├── guest/        index.ts
├── local/        index.ts
├── metamask/     index.ts, logo.ts, signer.ts
├── okx/          index.ts, logo.ts
├── onekey/       index.ts, logo.ts
├── passkey/      index.ts, signer.ts
├── readonly/     index.ts
└── remote/       index.ts
```

An adapter is one object:

```ts
import { defineAdapter } from '@sigport/core';

export const myWallet = () =>
  defineAdapter({
    id: 'my-wallet',
    kind: 'wallet',
    label: 'My Wallet',
    note: 'Key from your wallet',
    detect: ({ scope }) => (scope.myWallet?.nostr ? 'ready' : 'missing'),
    connect: ({ scope }) => MyWalletAccount.connect(scope),
  });
```

- **Needs a form or a QR code?** Describe it as a `view` (fields, actions, pairing), and the panel draws it.
- **Has apps people can install?** Give it a `catalog`, and the row gets a square that opens the list. The built-in lists are JSON in [`@sigport/apps`](packages/apps), versioned on their own.

The full contract is in [Writing an adapter](https://sigport.dev/docs/adapters/writing).

## Packages

```mermaid
graph TD
    apps["@sigport/apps<br/>extension and signer lists"]
    core["@sigport/core<br/>adapters, ranking, store"]
    elements["@sigport/elements<br/>&lt;sigport-signin&gt; &lt;sigport-button&gt;"]
    react["@sigport/react"]
    vue["@sigport/vue"]
    svelte["@sigport/svelte"]
    solid["@sigport/solid"]
    core --> apps
    elements --> core
    react --> elements
    vue --> elements
    svelte --> elements
    solid --> elements
```

| Package | What it is |
|---|---|
| [`@sigport/core`](packages/core) | Headless: adapters, `createSigport`, `planSignIn`, presentation helpers |
| [`@sigport/apps`](packages/apps) | The extension and signer app lists, as JSON, released on their own |
| [`@sigport/elements`](packages/elements) | The panel and the button, as web components, in the Graphite theme |
| [`@sigport/react`](packages/react) | `<SignIn>`, `<SignInButton>`, `useSigport`, `SigportProvider` |
| [`@sigport/vue`](packages/vue) | `<SignIn>`, `<SignInButton>`, `useSigport`, `provideSigport` |
| [`@sigport/svelte`](packages/svelte) | `<SignIn>`, `<SignInButton>`, `sigportStore` |
| [`@sigport/solid`](packages/solid) | `SignIn`, `SignInButton`, `useSigport`, `SigportContext` |
| [`@sigport/nostr-snap`](packages/snap) | A MetaMask Snap that holds a Nostr key (NIP-06 path), for the `metamask` adapter. Runs in MetaMask Flask until MetaMask allowlists it |

## Agent skills

The repository ships skills for coding agents in the [skills.sh](https://skills.sh) format:

```sh
npx skills add sigport/sigport
```

| Skill | For |
|---|---|
| [`sigport-implement`](skills/sigport-implement/SKILL.md) | Adding sign-in to an app and choosing the methods |
| [`sigport-create-adapter`](skills/sigport-create-adapter/SKILL.md) | Writing a new adapter |
| [`sigport-headless-ui`](skills/sigport-headless-ui/SKILL.md) | Building your own UI on the headless store |
| [`sigport-customize-components`](skills/sigport-customize-components/SKILL.md) | Restyling, rewording, extending or subclassing the components |

## Project structure

```
sigport/
├── .github/          workflows and README images
├── docs/             VitePress documentation
├── examples/
│   └── vanilla/      plain HTML example
├── packages/
│   ├── apps/         @sigport/apps
│   ├── core/         @sigport/core
│   ├── elements/     @sigport/elements
│   ├── react/        @sigport/react
│   ├── solid/        @sigport/solid
│   ├── svelte/       @sigport/svelte
│   └── vue/          @sigport/vue
├── scripts/          build helpers
├── site/             Astro landing page
├── skills/           agent skills
├── LICENSE
└── README.md
```

## Documentation

| Resource | Description |
|---|---|
| [Getting started](https://sigport.dev/docs/guide/getting-started) | Install, add the panel, get the account |
| [Choosing sign-in methods](https://sigport.dev/docs/guide/choosing-methods) | Include, exclude, options per adapter, ordering |
| [Apps and pairing](https://sigport.dev/docs/guide/apps) | The extension and signer lists, show more, the QR code |
| [Frameworks](https://sigport.dev/docs/guide/frameworks) | React, Vue, Svelte, Solid, Angular, HTML |
| [Your own UI](https://sigport.dev/docs/guide/headless) | The headless store and the presentation helpers |
| [Theming and customizing](https://sigport.dev/docs/guide/customize) | Tokens, parts, words, subclassing |
| [Built-in adapters](https://sigport.dev/docs/adapters/) | Every adapter and its options |
| [API reference](https://sigport.dev/docs/reference/api) | Every option, state field and action |
| [Coming from kernl](https://sigport.dev/docs/guide/kernl) | Keeping kernl's keys and stored accounts |

## Contributing

```sh
git clone https://github.com/sigport/sigport.git
cd sigport
pnpm install
pnpm build && pnpm test
pnpm --filter @sigport/example-vanilla dev   # the panel in a page
pnpm docs:dev                                # the docs
```

A new sign-in method is a new folder in `packages/core/src/adapters/`. Issues and pull requests are welcome.

<a href="https://github.com/sigport/sigport/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=sigport/sigport" alt="Contributors" />
</a>

## License

[MIT](LICENSE)

---

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=sigport/sigport&type=Date)](https://star-history.com/#sigport/sigport&Date)

</div>
