# Contributing

`pnpm install`, then `pnpm build`, `pnpm typecheck` and `pnpm test`. The transition tests run in a real browser: `pnpm test:e2e`. The first time, run `pnpm exec playwright install chromium`.

## Configurability policy

sigport is dropped into other people's apps, so every design decision has to stay in the implementer's hands. A change that adds a look, a motion, a word or a behaviour adds a way to change it:

| You add | They change it with |
|---|---|
| A color, size, radius, font, duration or easing | A `--sigport-*` token, set on `:host` and listed in the tokens table in `docs/guide/customize.md` |
| An element someone may want to restyle | A `part`, listed in the parts in `docs/guide/customize.md` |
| An animation or transition | `motion`, a `--sigport-*-duration` token, and the `animations` property / `sigport-transition` event. Animate only through `runTransition()` in `motion.ts` |
| Words | A key in `DEFAULT_STRINGS` |
| A behaviour (an attribute or property) | An attribute on `<sigport-signin>`. `<sigport-button>` takes it too, and so does each wrapper (React, Vue, Svelte, Solid). It is documented in `docs/` |
| An event | Documented in `docs/` |

`packages/elements/test/policy.test.ts` checks this on every `pnpm test`. It fails with the item to fix: an attribute a wrapper doesn't pass, a literal duration in the styles, a call to `element.animate()` outside `motion.ts`, a timer standing in for an animation's end, or a token, part or event missing from the docs. Its few exemptions each give a reason. Add one only with a reason a reviewer accepts.

## Transitions

When a snap can't be avoided, animate it. A slide or height change must never jump:

- Lay out what arrives *before* it moves. For example, the app list is fitted to the window before the slide starts.
- Keep what leaves frozen until it is out of sight.
- Tidy up when the animation ends, never on a timer.

`packages/elements/e2e/transitions.e2e.ts` samples the panel on every painted frame and fails on any of these:

- a jump in height;
- a height that turns back mid-change;
- an app list that changes length mid-slide;
- a page scroll;
- anything that changes after the animations stop.

When you add a transition, or a state the panel can be in, add a case there. Run the case against the code before your fix, to see it catch the glitch.
