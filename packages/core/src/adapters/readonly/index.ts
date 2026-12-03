import { ReadonlyAccount } from 'applesauce-accounts/accounts';
import { isHexKey } from 'applesauce-core/helpers';
import { decode } from 'nostr-tools/nip19';
import { defineAdapter } from '../../define.js';
import { ICONS } from '../_shared/icons.js';

const NIP05 = /^(?:([\w.+-]+)@)?([\w-]+(?:\.[\w-]+)+)$/;

/**
 * Find the public key someone pasted: hex, `npub`, `nprofile`, or a NIP-05
 * address such as `alice@example.com`.
 *
 * @param input - What was pasted; a `nostr:` prefix is allowed.
 * @param fetcher - Used for NIP-05 lookups. `fetch` by default.
 * @returns The hex public key.
 * @throws `invalid:person` when it is none of those.
 */
export async function locatePerson(input: string, fetcher: typeof fetch = fetch): Promise<string> {
  const text = input.trim().replace(/^nostr:/, '');
  if (isHexKey(text)) return text.toLowerCase();
  if (/^(npub|nprofile)1/.test(text)) {
    try {
      const decoded = decode(text);
      if (decoded.type === 'npub') return decoded.data;
      if (decoded.type === 'nprofile') return decoded.data.pubkey;
    } catch {
      throw new Error('invalid:person');
    }
  }
  const match = NIP05.exec(text);
  if (match) {
    const name = match[1] ?? '_';
    const domain = match[2]!;
    try {
      const response = await fetcher(`https://${domain}/.well-known/nostr.json?name=${encodeURIComponent(name)}`);
      const body = (await response.json()) as { names?: Record<string, string> };
      const pubkey = body.names?.[name];
      if (pubkey && isHexKey(pubkey)) return pubkey.toLowerCase();
    } catch {
      // Fall through to the refusal below.
    }
  }
  throw new Error('invalid:person');
}

/**
 * Watch as anyone, sign nothing.
 *
 * @example
 * ```ts
 * createSigport({ adapters: [readonly()] });
 * ```
 */
export const readonly = () =>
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
      actions: [{ id: 'continue', label: 'Continue', primary: true, needs: ['person'], run: async ({ values }) => ReadonlyAccount.fromPubkey(await locatePerson(values.person ?? '')) }],
    },
  });
