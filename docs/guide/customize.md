# Theming and customizing

The panel ships with a neutral skin called Graphite: zinc grays, a near-black accent, light and dark. Change it from the outside, from lightest touch to heaviest.

## Tokens

Every color, radius and font is a CSS custom property:

```css
sigport-signin,
sigport-button {
  --sigport-accent: #2563eb;
  --sigport-accent-ink: #ffffff;
  --sigport-radius: 16px;
  --sigport-font: 'Geist', system-ui, sans-serif;
}
```

| Token | Used for |
|---|---|
| `--sigport-accent`, `--sigport-accent-ink` | Top-row border, primary buttons, focus ring; text on them |
| `--sigport-raised`, `--sigport-bg`, `--sigport-sunken` | Card, rows and inputs, tiles |
| `--sigport-ink`, `--sigport-muted` | Text |
| `--sigport-line`, `--sigport-line-strong` | Borders |
| `--sigport-top-bg` | The suggested row's fill |
| `--sigport-danger`, `--sigport-ok` | Errors; a relay that answered |
| `--sigport-radius`, `--sigport-width` | Corner radius, panel width |
| `--sigport-pad`, `--sigport-lede-size` | Padding inside the card (`clamp(20px, 5vw, 32px)`), the lede's font size (`14px`) |
| `--sigport-font`, `--sigport-mono` | Type |
| `--sigport-duration`, `--sigport-ease` | Motion: see [Motion](#motion) |
| `--sigport-hover-duration`, `--sigport-pulse-duration`, `--sigport-pulse-ease` | A row's hover; the pulsing dot while waiting |

## Motion

The panel slides between the list and each method's screen. The card's height follows its content: when the panel slides, when you click `Show more`, when an error appears, when the pairing code arrives. When a screen is swapped in place, such as the relays editor or signing in, the new content fades in. `<sigport-button>`'s dialog fades in and out. A slide never jumps: the app list is fitted to the window before the slide starts, and the pane that leaves keeps its content until it is out of sight.

Every animation can be turned off, retimed or replaced.

**Off.** `motion="auto"` is the default. It animates unless the system asks for reduced motion. `motion="none"` never animates. `motion="full"` always animates, even under reduced motion. With motion off, every change is instant, and focus still moves to the new screen.

```html
<sigport-signin motion="none"></sigport-signin>
```

**Timing.** `--sigport-duration` (`340ms`) times slides and height changes. Swaps and the dialog take 60% of it. `0ms` turns all of them off. Each kind can be set on its own with `--sigport-{slide,resize,swap,dialog}-{duration,ease}`. A kind without its own ease uses `--sigport-ease`.

```css
sigport-signin { --sigport-duration: 500ms; --sigport-swap-duration: 120ms; --sigport-slide-ease: cubic-bezier(0.3, 0, 0, 1); }
```

**Your own animation.** Set `animations` to replace a kind with a function, or to turn one off with `false`. A function gets the element to animate and what it needs: for `resize`, the height before and after; for `slide`, the two panes and the track's start and end transforms; and the token timing. When it is called, the panel is already in its end state (for a slide, the track has moved and the pane that leaves is out of view), so the function only animates *from* somewhere. Return the `Animation` (or a promise). The panel waits for it before it hides the pane that left and moves focus.

```js
panel.animations = {
  // No slide: the arriving pane fades in where it is.
  slide: ({ panes, duration }) => panes.to.animate([{ opacity: 0 }, { opacity: 1 }], { duration }),
  swap: false, // swap the content without a fade
};
```

`builtInAnimations` from `@sigport/elements` holds the defaults, so you can add to them instead:

```js
import { builtInAnimations } from '@sigport/elements';

panel.animations = {
  // The slide, with the arriving pane fading in as it comes.
  slide: (context) => [builtInAnimations.slide(context), context.panes.to.animate([{ opacity: 0 }, { opacity: 1 }], { duration: context.duration })],
};
```

The kinds are `slide`, `resize` (with `cause: 'slide'` or `'content'`), `swap` and `dialog`.

Without JavaScript access to the element, use the `sigport-transition` event instead. It fires before each animation, bubbles out of the shadow root, and carries the same details. `preventDefault()` skips the built-in animation, and `event.detail.waitUntil(promise)` makes the panel wait for yours:

```js
document.addEventListener('sigport-transition', (event) => {
  if (event.detail.kind !== 'slide') return;
  event.preventDefault();
  event.detail.waitUntil(myAnimation(event.detail.panes).finished);
});
```

The parts `viewport` (the box whose height animates), `track` (the strip that slides) and `pane` (each pane, also `pane-list` and `pane-detail`) are there for CSS you add around these.

## Light and dark

`theme="auto"` (the default) follows the system. `theme="light"` and `theme="dark"` force one. To restyle dark mode, set the tokens under `[theme='dark']`.

## Fitting into your own card

- `bare` drops the card's background, border and radius, so the panel sits inside your modal.
- `hide-footer` removes "Secured by sigport".
- `hide-apps`, `apps-limit` and `apps-more` control the extension and signer app lists, and `manual-pairing` waits for a click before showing the QR code. `relay-timeout`, `suggest-relays`, `relay-monitors`, `monitor-pubkeys` and `monitor-max-age` set up the pairing relays. See [Apps and pairing](./apps).
- `compact` gives a shorter layout for tight spaces: a smaller code, copy beside the relay, and field labels read only by screen readers.
- `motion="none"` turns the animations off; `--sigport-duration` retimes them. See [Motion](#motion).

## Matching an existing screen

To make the panel look like a sign-in screen you already have, without subclassing:

- `hide-chevrons` draws no chevron on rows that open another view.
- `sides="disabled"` keeps the square on the right of a row only on rows that can't be used, such as a missing extension's link to NIP-07. `sides="none"` drops them all. The default, `all`, also gives usable rows an info or apps square.
- `hide-apps="extension"` hides only that adapter's apps (a comma-separated list of ids; bare `hide-apps` hides them all). With the extension's apps hidden, a missing extension is a disabled "None found" row with an info square, rather than a row that opens the extension list.
- `paste-first`, with `manual-pairing`, puts the remote signer's paste field first, then "or pair from the signer" and the button that shows the code.
- Each method's tile is its own part, `tile-<id>`, so it can be colored on its own:

  ```css
  sigport-signin::part(tile-extension) { background: #7c3aed; color: #fff; }
  sigport-signin::part(tile-remote) { background: #ede9fe; color: #5b21b6; }
  sigport-signin::part(tile-guest) { background: var(--sigport-accent); color: var(--sigport-accent-ink); }
  ```
- A remembered or signed-in account's name has a slot, `account-<pubkey>`, with the name sigport knows as its fallback. Fill it with the profile name:

  ```html
  <sigport-signin>
    <span slot="account-3bf0c63f…459d">fiatjaf</span>
  </sigport-signin>
  ```

## Parts

For anything the tokens don't reach:

```css
sigport-signin::part(title) { font-family: 'Fraunces', serif; }
sigport-signin::part(row) { min-height: 56px; }
```

The parts are `card`, `header`, `title`, `lede`, `list`, `item`, `row`, `tile`, `side`, `button`, `more` (a `Show more` button), `field`, `input`, `qr`, `qr-code` (the code itself, a link on phones), `relay` (the relay line under it), `relays` and `suggestions` (the relays editor and its suggestions), and `error`. The moving parts are `viewport`, `track`, `pane`, `pane-list` and `pane-detail`: see [Motion](#motion). Each adapter's tile is also `tile-<id>`, such as `tile-extension`.

`::part()` can't be combined with classes, so a row's emphasis, adapter and state are parts too:

| Part | Row |
|---|---|
| `row-top`, `row-likely`, `row-quiet` | Its emphasis: the suggested row, a likely one, the rest |
| `row-<id>` | One adapter's row, such as `row-passkey` |
| `row-disabled` | A row that can't be used |
| `row-dashed` | The throwaway's dashed row |
| `row-app`, `row-pairing` | An app in a list; the button that shows a pairing code |

```css
sigport-signin::part(row-top) { background: var(--brand-accent-soft); border-color: var(--brand-accent); }
sigport-signin::part(row-dashed) { border-color: var(--brand-accent); }
sigport-signin::part(row-disabled) { opacity: 1; color: #71717a; }
```

The list of methods is `list`, and each of its items is `item`, also named by emphasis (`item-top`, `item-likely`, `item-quiet`); the "Other sign-in options" button's item is `item-toggle`. The list is already a CSS grid, so two columns take a few lines:

```css
sigport-signin.tiles::part(list) { grid-template-columns: 1fr 1fr; }
sigport-signin.tiles::part(item-top), sigport-signin.tiles::part(item-toggle) { grid-column: 1 / -1; }
sigport-signin.tiles::part(row) { flex-direction: column; align-items: flex-start; min-height: 120px; }
```

The [homepage](https://sigport.dev/) demo's Custom layout is built this way. `<sigport-button>` also has `dialog`.

## Words

```js
panel.strings = { title: 'Log in to Acme', lede: 'Pick whatever you already use.' };
```

Every key is in `DEFAULT_STRINGS` from `@sigport/elements`. Error sentences come from `createSigport({ messages })`. See [Errors](../reference/errors).

## Labels, notes and app lists

Adapters carry their own words and catalogs. Pass options, or spread and override:

```ts
import { extensions } from '@sigport/apps';
import { extension } from '@sigport/core/adapters/extension';
import { passkey } from '@sigport/core/adapters/passkey';

createSigport({
  adapters: [
    extension({ apps: [...extensions, { id: 'mine', name: 'My Signer', platforms: 'Chrome', href: 'https://example.com', link: 'download' }] }),
    { ...passkey(), label: 'Face ID or fingerprint' },
  ],
});
```

## Subclassing

`SigportSignIn` is a [Lit](https://lit.dev) element. Import it from `@sigport/elements`, which registers nothing, then extend it:

```ts
import { SigportSignIn } from '@sigport/elements';
import { css } from 'lit';

class AcmeSignIn extends SigportSignIn {
  static override styles = [SigportSignIn.styles, css`.label { display: none; }`];
}
customElements.define('acme-signin', AcmeSignIn);
```

If you need different markup altogether, build [your own UI](./headless) on the headless core.
