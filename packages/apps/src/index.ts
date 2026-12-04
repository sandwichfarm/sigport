import extensionList from '../extensions.json' with { type: 'json' };
import signerList from '../signers.json' with { type: 'json' };

/**
 * An app the sign-in panel can point people to: a browser extension, a
 * signer app, or anything else an adapter lists. Plain data, so a list can
 * live in JSON and be edited without touching code.
 */
export interface App {
  /** Stable id, such as `alby`. */
  readonly id: string;
  /** Shown name, such as `Alby`. */
  readonly name: string;
  /** Where it runs, such as `Chrome, Firefox`. */
  readonly platforms: string;
  /** Where to get it, or open it for web apps. */
  readonly href: string;
  /** `download` installs something; `open` is a web app or a page to read. */
  readonly link: 'download' | 'open';
  /** An image URL for its tile. Without one, the tile shows its first letter. */
  readonly logo?: string;
  /** How to tell it is the one in this page. `{ global: 'alby' }` means `window.alby` is set. */
  readonly detect?: { readonly global: string };
}

/** Browser extensions that sign for pages (NIP-07). Edit `extensions.json` to change the list. */
export const extensions: readonly App[] = extensionList as readonly App[];

/** Signer apps that pair over Nostr Connect (NIP-46). Edit `signers.json` to change the list. */
export const signers: readonly App[] = signerList as readonly App[];

/** Changes to a list of apps: drop some by id, add some, or keep only some. */
export interface AppChanges {
  /** Ids to drop. */
  readonly remove?: readonly string[];
  /** Apps to add at the end, or to replace the one with the same id. */
  readonly add?: readonly App[];
  /** Keep only these ids, in this order. */
  readonly only?: readonly string[];
}

/**
 * A list of apps with some changed.
 *
 * @example
 * ```ts
 * editApps(extensions, { remove: ['flamingo'], add: [{ id: 'mine', name: 'Mine', platforms: 'Chrome', href: 'https://…', link: 'download' }] });
 * ```
 */
export function editApps(list: readonly App[], changes: AppChanges): App[] {
  const added = new Map((changes.add ?? []).map((app) => [app.id, app]));
  const removed = new Set(changes.remove ?? []);
  let result = list.filter((app) => !removed.has(app.id)).map((app) => added.get(app.id) ?? app);
  const present = new Set(result.map((app) => app.id));
  result = [...result, ...[...added.values()].filter((app) => !present.has(app.id))];
  if (changes.only) {
    const byId = new Map(result.map((app) => [app.id, app]));
    result = changes.only.flatMap((id) => byId.get(id) ?? []);
  }
  return result;
}
