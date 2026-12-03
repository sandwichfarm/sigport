# sigport: Nostr sign-in for any web app

sigport puts a Nostr sign-in panel in your app. It reads the page without prompting, ranks the ways to sign in for the person in front of it, and hands you an account that signs.

- **Ways in:** browser extension (NIP-07), remote signer (NIP-46), passkey, MetaMask Snap, OKX Wallet, OneKey, a password-encrypted local key, read-only, and a throwaway guest key.
- **Frameworks:** React, Vue, Svelte, Solid, Angular, plain HTML.
- **Price:** free and open source, MIT licensed.

## Install

```sh
npm i @sigport/elements
```

```html
<script type="module">import '@sigport/elements/define';</script>
<sigport-signin app-name="My app"></sigport-signin>
```

## Links

- Docs: https://sandwichfarm.github.io/sigport/docs/
- Source: https://github.com/sandwichfarm/sigport
- Agent skills: `npx skills add sandwichfarm/sigport`
- For agents: https://sandwichfarm.github.io/sigport/llms.txt
