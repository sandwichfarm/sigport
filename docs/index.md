---
layout: home
title: sigport
titleTemplate: Nostr sign-in for any web app

hero:
  name: sigport
  text: Nostr sign-in for any web app
  tagline: Browser extensions, remote signers, passkeys and wallets behind one adapter interface. Drop in a component, or keep the logic and draw your own.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Write an adapter
      link: /adapters/writing

features:
  - title: Nine ways in
    details: NIP-07 extensions, NIP-46 remote signers, passkeys, MetaMask Snaps, OKX, OneKey, a local encrypted key, read-only, and a throwaway guest key.
  - title: Ranked for the person in front of it
    details: sigport reads the page without prompting. An installed extension goes first, then detected wallets; a newcomer is offered a passkey first.
  - title: Every layer is yours
    details: Use the component, bind the headless store to your own markup, or call the adapters directly. React, Vue, Svelte, Solid, Angular and plain HTML.
  - title: One file per adapter
    details: An adapter is a plain object. Folders under adapters/ are the whole list, and a new one works in every framework without UI code.
---
