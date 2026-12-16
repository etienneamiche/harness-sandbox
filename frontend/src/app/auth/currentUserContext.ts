import { createContext } from 'react';
import type { CurrentUser } from './auth.queries';

/** Holds the current user: given by AuthProvider, read by useCurrentUser and useCan. */
export const CurrentUserContext = createContext<CurrentUser | null>(null);
