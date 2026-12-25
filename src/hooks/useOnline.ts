/**
 * Whether the device seems to be online; see services/connectivity.
 */
import { useSyncExternalStore } from 'react';
import { isOnline, subscribeConnectivity } from '../services/connectivity';

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeConnectivity, isOnline, isOnline);
}
