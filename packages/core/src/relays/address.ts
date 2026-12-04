/**
 * A relay address as people type it, made usable: `relay.example.com` becomes
 * `wss://relay.example.com`. Only `wss://` is accepted, plus `ws://` for
 * localhost, since a secure page cannot open anything else.
 *
 * @returns The address, or `null` when it is not a relay address.
 */
export function relayAddress(input: string): string | null {
  let text = input.trim();
  if (!text) return null;
  if (!/^[a-z]+:\/\//i.test(text)) text = `wss://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && local)) return null;
  if (!url.hostname.includes('.') && !local) return null;
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
}

/** An address without its scheme, for showing: `wss://relay.example.com` → `relay.example.com`. */
export const shortRelay = (url: string): string => url.replace(/^wss?:\/\//, '');
