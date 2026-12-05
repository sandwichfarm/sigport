import type { Adapter } from './types.js';
import { extension, type ExtensionOptions } from './adapters/extension/index.js';
import { guest, type GuestOptions } from './adapters/guest/index.js';
import { local, type LocalOptions } from './adapters/local/index.js';
import { metamask, type MetaMaskOptions } from './adapters/metamask/index.js';
import { onekey } from './adapters/onekey/index.js';
import { passkey, type PasskeyOptions } from './adapters/passkey/index.js';
import { readonly, type ReadonlyOptions } from './adapters/readonly/index.js';
import { remote, type RemoteOptions } from './adapters/remote/index.js';

export { extension, guest, local, metamask, onekey, passkey, readonly, remote };
export { exportSession, isRemoteAccount } from './adapters/remote/index.js';

/** The id of every built-in adapter, in the order `all()` gives them. */
export const BUILT_IN_IDS = ['extension', 'remote', 'metamask', 'onekey', 'passkey', 'local', 'readonly', 'guest'] as const;

/** A built-in adapter id. */
export type BuiltInId = (typeof BUILT_IN_IDS)[number];

/** What `all()` is told: which to drop or keep, and options per adapter. */
export interface AllOptions {
  /** Drop these. */
  readonly exclude?: readonly BuiltInId[];
  /** Keep only these. */
  readonly include?: readonly BuiltInId[];
  readonly extension?: ExtensionOptions;
  readonly remote?: RemoteOptions;
  readonly metamask?: MetaMaskOptions;
  readonly passkey?: PasskeyOptions;
  readonly local?: LocalOptions;
  readonly readonly?: ReadonlyOptions;
  readonly guest?: GuestOptions;
}

/**
 * Every built-in adapter, in kernl's order, minus any excluded.
 *
 * @example
 * ```ts
 * createSigport({ adapters: all({ exclude: ['metamask', 'onekey'], metamask: { snapId: 'npm:@sigport/snap' } }) });
 * ```
 */
export function all(options: AllOptions = {}): Adapter[] {
  const make: Record<BuiltInId, () => Adapter> = {
    extension: () => extension(options.extension),
    remote: () => remote(options.remote),
    metamask: () => metamask(options.metamask),
    onekey: () => onekey(),
    passkey: () => passkey(options.passkey),
    local: () => local(options.local),
    readonly: () => readonly(options.readonly),
    guest: () => guest(options.guest),
  };
  return BUILT_IN_IDS.filter((id) => (!options.include || options.include.includes(id)) && !options.exclude?.includes(id)).map((id) => make[id]());
}
