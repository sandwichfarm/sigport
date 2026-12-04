/** Opens a socket to `url` and resolves with the milliseconds it took, or rejects. */
export type RelayProbe = (url: string, timeoutMs: number, signal: AbortSignal) => Promise<number>;

/**
 * Whether a relay answers: opens a WebSocket and closes it again. Resolves with
 * the round trip in ms; rejects on error, timeout or abort, closing the socket.
 */
export const probeRelay: RelayProbe = (url, timeoutMs, signal) =>
  new Promise<number>((resolve, reject) => {
    if (signal.aborted) return reject(new Error('aborted'));
    const started = Date.now();
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch (reason) {
      return reject(reason);
    }
    const finish = (error?: Error): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      socket.onopen = socket.onerror = null;
      try {
        socket.close();
      } catch {
        // Closing a socket that never opened can throw in some browsers.
      }
      if (error) reject(error);
      else resolve(Date.now() - started);
    };
    const onAbort = (): void => finish(new Error('aborted'));
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs);
    signal.addEventListener('abort', onAbort, { once: true });
    socket.onopen = () => finish();
    socket.onerror = () => finish(new Error('unreachable'));
  });
