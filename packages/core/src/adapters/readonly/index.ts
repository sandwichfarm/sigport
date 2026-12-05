import { ReadonlyAccount } from 'applesauce-accounts/accounts';
import { isHexKey } from 'applesauce-core/helpers';
import { decode } from 'nostr-tools/nip19';
import { defineAdapter } from '../../define.js';
import { ICONS } from '../_shared/icons.js';

const NIP05 = /^(?:([\w.+-]+)@)?([\w-]+(?:\.[\w-]+)+)$/;

/** Who someone pasted, and the relays their address names. */
export interface Person {
  /** Hex public key, lower case. */
  readonly pubkey: string;
  /** Relays an `nprofile` names, or that a NIP-05 address lists for them. May be empty. */
  readonly relays: readonly string[];
}

/**
 * Find who someone pasted, keeping the relays their address names: hex,
 * `npub`, `nprofile` (with its relays), or a NIP-05 address such as
 * `alice@example.com` (with the relays its `nostr.json` lists). Bech32 is
 * read in either letter case.
 *
 * @param input - What was pasted; a `nostr:` prefix is allowed.
 * @param fetcher - Used for NIP-05 lookups. `fetch` by default.
 * @returns The hex public key and any relays.
 * @throws `invalid:person` when it is none of those.
 */
export async function locateProfile(input: string, fetcher: typeof fetch = fetch): Promise<Person> {
  const text = input.trim().replace(/^nostr:/i, '');
  if (isHexKey(text)) return { pubkey: text.toLowerCase(), relays: [] };
  if (/^(npub|nprofile)1/i.test(text)) {
    try {
      const decoded = decode(text);
      if (decoded.type === 'npub') return { pubkey: decoded.data, relays: [] };
      if (decoded.type === 'nprofile') return { pubkey: decoded.data.pubkey, relays: decoded.data.relays ?? [] };
    } catch {
      // Fall through to the refusal below.
    }
    throw new Error('invalid:person');
  }
  const match = NIP05.exec(text);
  if (match) {
    const name = match[1] ?? '_';
    const domain = match[2]!;
    try {
      const response = await fetcher(`https://${domain}/.well-known/nostr.json?name=${encodeURIComponent(name)}`);
      const body = (await response.json()) as { names?: Record<string, string>; relays?: Record<string, unknown> };
      const pubkey = body.names?.[name];
      if (pubkey && isHexKey(pubkey)) {
        const listed = body.relays?.[pubkey] ?? body.relays?.[pubkey.toLowerCase()];
        const relays = Array.isArray(listed) ? listed.filter((r): r is string => typeof r === 'string') : [];
        return { pubkey: pubkey.toLowerCase(), relays };
      }
    } catch {
      // Fall through to the refusal below.
    }
  }
  throw new Error('invalid:person');
}

/**
 * Find the public key someone pasted: hex, `npub`, `nprofile`, or a NIP-05
 * address such as `alice@example.com`. Use {@link locateProfile} to keep the
 * relays too.
 *
 * @param input - What was pasted; a `nostr:` prefix is allowed.
 * @param fetcher - Used for NIP-05 lookups. `fetch` by default.
 * @returns The hex public key.
 * @throws `invalid:person` when it is none of those.
 */
export async function locatePerson(input: string, fetcher: typeof fetch = fetch): Promise<string> {
  return (await locateProfile(input, fetcher)).pubkey;
}

/** What `readonly()` is told. */
export interface ReadonlyOptions {
  /**
   * The host's own lookup, in place of {@link locateProfile}: given what was
   * pasted, resolve to a hex public key (or a {@link Person}, to keep relays),
   * or throw `invalid:person`.
   */
  readonly locate?: (input: string) => Promise<string | Person>;
}

/**
 * Watch as anyone, sign nothing.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [readonly()] });
 * // or with the host's own lookup:
 * createSigport({ adapters: [readonly({ locate: (input) => host.people.locate(input) })] });
 * ```
 */
export const readonly = (options: ReadonlyOptions = {}) =>
  defineAdapter({
    id: 'readonly',
    kind: 'readonly',
    label: 'Read-only',
    note: 'See as anyone, sign nothing',
    icon: ICONS.eye,
    accountTypes: ['readonly'],
    view: {
      title: 'Read-only',
      fields: [{ name: 'person', label: 'Identity', placeholder: 'npub, nprofile, name@domain or hex', mono: true, autocomplete: 'off' }],
      actions: [
        {
          id: 'continue',
          label: 'Continue',
          primary: true,
          needs: ['person'],
          run: async ({ values }) => {
            const found = await (options.locate ?? locateProfile)(values.person ?? '');
            const person: Person = typeof found === 'string' ? { pubkey: found, relays: [] } : found;
            const account = ReadonlyAccount.fromPubkey(person.pubkey.toLowerCase());
            // Remembered with the account, so the person's profile can be fetched from their relays.
            if (person.relays.length) account.metadata = { relays: [...person.relays] };
            return account;
          },
        },
      ],
    },
  });
