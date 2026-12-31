import { useSyncExternalStore } from 'react';

import { isOnline, onConnectivityChange } from '../sync/connectivity';

function subscribe(listener: () => void): () => void {
  return onConnectivityChange(() => listener());
}

/**
 * Whether the device has a network connection, as the browser reports it (always true on the
 * phone, which works without connection anyway). Online-only browsers disable writes without it.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, isOnline);
}
