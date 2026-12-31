/**
 * iPhone and Android: without a network-state module (none is installed), the app assumes it is
 * online and learns otherwise from failed requests. The upload engine retries with a capped wait
 * (src/data/sync/backoff.ts) and again when the app returns to the foreground. See
 * connectivity.web.ts for the browser, which does tell.
 */
export function isOnline(): boolean {
  return true;
}

/** Calls `listener` when connectivity changes (never on the phone). Returns the unsubscribe. */
export function onConnectivityChange(_listener: (online: boolean) => void): () => void {
  return () => {};
}
