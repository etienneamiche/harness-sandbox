import { useSyncExternalStore } from 'react';

/** Whether an answer of the API said that the user is no longer signed in. Outside React: apiFetch
    sets it. Only the sign-in of Authentik brings it back, which loads the page again. */
let expired = false;
const listeners = new Set<() => void>();

export function expireSession(): void {
  expired = true;
  for (const listener of listeners) listener();
}

/** For the tests: each one starts with a valid session. */
export function resetSession(): void {
  expired = false;
  for (const listener of listeners) listener();
}

export function useSessionExpired(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => expired,
  );
}
