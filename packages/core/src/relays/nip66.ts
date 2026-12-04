import { verifyEvent, type Event } from 'nostr-tools/pure';
import { relayAddress } from './address.js';

/** The relay monitors asked by default (NIP-66). */
export const DEFAULT_RELAY_MONITORS: readonly string[] = ['wss://relaypag.es', 'wss://relay.nostr.watch', 'wss://monitorlizard.nostr1.com'];

/** How relay suggestions are found. Every field is optional. */
export interface RelaySuggestionOptions {
  /** Relays that carry monitor reports (kind 30166). */
  readonly monitors?: readonly string[];
  /** Only trust reports from these monitor pubkeys (hex). Any monitor by default. */
  readonly authors?: readonly string[];
  /** Ignore reports older than this: ms, or `'12h'`, `'30m'`, `'2d'`. 12 hours by default. */
  readonly maxAge?: number | string;
  /** How long to wait for monitors, in ms. 5000 by default. */
  readonly timeoutMs?: number;
  /** Replace where suggestions come from: a function giving the reports. Tests and custom indexes use it. */
  readonly source?: (options: { readonly since: number; readonly signal: AbortSignal }) => Promise<readonly Event[]>;
}

/** A relay that monitors report as up. */
export interface RelaySuggestion {
  readonly url: string;
  /** Its own name (NIP-11), when it gives one. */
  readonly name?: string;
  /** The best reported time to open a connection, in ms. */
  readonly rtt?: number;
  /** How many monitors reported it. */
  readonly monitors: number;
  /** When it was last checked, in seconds since 1970. */
  readonly checkedAt: number;
}

/** `'12h'` → 43 200 000. Numbers are ms already. */
export function durationMs(value: number | string | undefined, fallback: number): number {
  if (typeof value === 'number') return value;
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i);
  if (!match) return fallback;
  const unit = { ms: 1, s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[(match[2] ?? 'ms').toLowerCase() as 'ms'];
  return Number(match[1]) * unit;
}

/** Ask each monitor for recent reports over a plain WebSocket. Any failure gives no reports from that monitor. */
function fromMonitors(monitors: readonly string[], authors: readonly string[] | undefined, timeoutMs: number) {
  return ({ since, signal }: { since: number; signal: AbortSignal }): Promise<Event[]> =>
    Promise.all(
      // `relaypag.es` and `wss://relaypag.es` both work; anything else is dropped.
      [...new Set(monitors.map((monitor) => relayAddress(monitor)).filter((monitor): monitor is string => Boolean(monitor)))].map(
        (url) =>
          new Promise<Event[]>((resolve) => {
            const events: Event[] = [];
            let socket: WebSocket | undefined;
            const done = (): void => {
              clearTimeout(timer);
              signal.removeEventListener('abort', done);
              try {
                socket?.close();
              } catch {
                // Nothing to do: the monitor is gone either way.
              }
              resolve(events);
            };
            const timer = setTimeout(done, timeoutMs);
            signal.addEventListener('abort', done, { once: true });
            try {
              socket = new WebSocket(url);
            } catch {
              return done();
            }
            socket.onopen = () => socket!.send(JSON.stringify(['REQ', 'sigport', { kinds: [30166], since, limit: 2000, ...(authors?.length ? { authors } : {}) }]));
            socket.onmessage = (message) => {
              try {
                const data = JSON.parse(String(message.data));
                if (data[0] === 'EVENT' && data[2]) events.push(data[2]);
                if (data[0] === 'EOSE' || data[0] === 'CLOSED') done();
              } catch {
                // A message that is not JSON is skipped.
              }
            };
            socket.onerror = done;
          }),
      ),
    ).then((lists) => lists.flat());
}

interface Report {
  readonly event: Event;
  readonly url: string;
}

/**
 * The cheap checks, before any signature is verified: recent, trusted,
 * public relays that need no payment or login, and only the newest report
 * per monitor and relay (monitors republish often).
 */
function candidates(events: readonly Event[], options: { readonly since: number; readonly authors?: readonly string[] }): Report[] {
  const trusted = options.authors?.length ? new Set(options.authors) : null;
  const newest = new Map<string, Report>();
  for (const event of events) {
    try {
      if (!event || event.kind !== 30166 || typeof event.created_at !== 'number' || event.created_at < options.since) continue;
      if (trusted && !trusted.has(event.pubkey)) continue;
      const tag = (name: string) => event.tags.filter((entry) => entry[0] === name).map((entry) => entry[1] ?? '');
      const url = relayAddress(tag('d')[0] ?? '');
      if (!url) continue;
      const network = tag('n')[0];
      if (network && network !== 'clearnet') continue;
      const requirements = tag('R');
      if (requirements.includes('auth') || requirements.includes('payment')) continue;
      const key = `${event.pubkey}\n${url}`;
      const kept = newest.get(key);
      if (!kept || kept.event.created_at < event.created_at) newest.set(key, { event, url });
    } catch {
      // A malformed report is skipped.
    }
  }
  return [...newest.values()];
}

function verified(report: Report): boolean {
  try {
    // Verify a plain copy: nostr-tools remembers a verified event on the object itself, and a copy made with spread keeps that mark.
    const { id, pubkey, created_at, kind, tags, content, sig } = report.event;
    return verifyEvent({ id, pubkey, created_at, kind, tags, content, sig });
  } catch {
    return false;
  }
}

function summarize(reports: readonly Report[]): RelaySuggestion[] {
  const byUrl = new Map<string, { url: string; name?: string; rtt?: number; monitors: Set<string>; checkedAt: number }>();
  for (const { event, url } of reports) {
    const rtt = Number(event.tags.find((entry) => entry[0] === 'rtt-open')?.[1]);
    let name: string | undefined;
    try {
      const info = JSON.parse(event.content || '{}') as { name?: unknown };
      if (typeof info.name === 'string' && info.name.trim()) name = info.name.trim().slice(0, 60);
    } catch {
      // Content without relay info is fine.
    }
    const entry = byUrl.get(url) ?? { url, monitors: new Set<string>(), checkedAt: 0 };
    entry.monitors.add(event.pubkey);
    entry.checkedAt = Math.max(entry.checkedAt, event.created_at);
    if (Number.isFinite(rtt) && rtt > 0) entry.rtt = entry.rtt === undefined ? rtt : Math.min(entry.rtt, rtt);
    if (name && !entry.name) entry.name = name;
    byUrl.set(url, entry);
  }
  return [...byUrl.values()]
    .map(({ monitors, ...rest }) => ({ ...rest, monitors: monitors.size }))
    .sort((a, b) => b.monitors - a.monitors || (a.rtt ?? 1e9) - (b.rtt ?? 1e9));
}

/** Turn monitor reports into suggestions: verified, recent, public relays that need no payment or login. */
export function suggestionsFrom(events: readonly Event[], options: { readonly since: number; readonly authors?: readonly string[] }): RelaySuggestion[] {
  return summarize(candidates(events, options).filter(verified));
}

/** The same, verifying in small batches so a page stays responsive while hundreds of reports are checked. */
async function suggestionsFromSlowly(events: readonly Event[], options: { readonly since: number; readonly authors?: readonly string[] }, signal: AbortSignal): Promise<RelaySuggestion[]> {
  const pending = candidates(events, options);
  const kept: Report[] = [];
  for (let start = 0; start < pending.length; start += 20) {
    if (signal.aborted) return [];
    for (const report of pending.slice(start, start + 20)) if (verified(report)) kept.push(report);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return summarize(kept);
}

/**
 * Relays that monitors report as up recently (NIP-66). Never throws: with no
 * monitors, no recent reports or no network, it gives an empty list.
 */
export async function discoverRelays(options: RelaySuggestionOptions = {}, signal: AbortSignal = new AbortController().signal): Promise<RelaySuggestion[]> {
  try {
    const since = Math.floor((Date.now() - durationMs(options.maxAge, 12 * 36e5)) / 1000);
    const source = options.source ?? fromMonitors(options.monitors ?? DEFAULT_RELAY_MONITORS, options.authors, options.timeoutMs ?? 5000);
    const events = await source({ since, signal });
    return await suggestionsFromSlowly(events, { since, ...(options.authors ? { authors: options.authors } : {}) }, signal);
  } catch {
    return [];
  }
}

/** Suggestions matching what someone typed, best first. */
export function matchRelays(suggestions: readonly RelaySuggestion[], query: string, limit = 5): RelaySuggestion[] {
  const text = query.trim().toLowerCase().replace(/^wss?:\/\//, '');
  if (!text) return suggestions.slice(0, limit);
  const host = (url: string) => url.replace(/^wss?:\/\//, '');
  const starts = suggestions.filter((entry) => host(entry.url).startsWith(text) || host(entry.url).includes(`.${text}`));
  const contains = suggestions.filter((entry) => !starts.includes(entry) && (host(entry.url).includes(text) || entry.name?.toLowerCase().includes(text)));
  return [...starts, ...contains].slice(0, limit);
}
