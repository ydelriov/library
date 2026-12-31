/**
 * Browser: `navigator.onLine` and its `online` / `offline` events. `false` is reliable (no network
 * at all); `true` may still fail (the requests say so). See connectivity.ts for the phone.
 */
export function isOnline(): boolean {
  const navigator = globalThis.navigator as Navigator | undefined;
  return navigator?.onLine !== false;
}

/** Calls `listener` when the browser goes online or offline. Returns the unsubscribe. */
export function onConnectivityChange(listener: (online: boolean) => void): () => void {
  const target = globalThis as unknown as Partial<Pick<Window, 'addEventListener' | 'removeEventListener'>>;
  if (typeof target.addEventListener !== 'function') return () => {};
  const online = () => listener(true);
  const offline = () => listener(false);
  target.addEventListener('online', online);
  target.addEventListener('offline', offline);
  return () => {
    target.removeEventListener?.('online', online);
    target.removeEventListener?.('offline', offline);
  };
}
