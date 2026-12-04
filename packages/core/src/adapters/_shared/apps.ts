import type { App } from '@sigport/apps';

/**
 * How an adapter is told which apps to list:
 *
 * - a list, used as it is;
 * - a function, given the default list, returning the list to use;
 * - `false`, to list none (no apps section, no drill-in).
 */
export type AppsOption = readonly App[] | false | ((defaults: readonly App[]) => readonly App[]);

/** The apps options every adapter with a catalog takes. */
export interface AppsOptions {
  /** Which apps to list. The defaults from `@sigport/apps` when omitted. */
  readonly apps?: AppsOption;
  /** How many to list before a `Show more` button: a number, `'auto'` (as many as fit the window; the default in the panel) or `'none'`. */
  readonly appsLimit?: number | 'auto' | 'none';
  /** The words on that button. `{count}` is the number hidden. */
  readonly appsMore?: string;
}

/** The catalog fields for `defineAdapter`, from an adapter's options. */
export function catalogFrom(options: AppsOptions, defaults: readonly App[]) {
  const apps = options.apps === undefined ? defaults : options.apps === false ? [] : typeof options.apps === 'function' ? options.apps(defaults) : options.apps;
  return {
    catalog: apps,
    ...(options.appsLimit !== undefined ? { catalogLimit: options.appsLimit } : {}),
    ...(options.appsMore !== undefined ? { catalogMore: options.appsMore } : {}),
  };
}
