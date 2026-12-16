import { use } from 'react';
import type { CurrentUser } from './auth.queries';
import { CurrentUserContext } from './currentUserContext';

/** The current user, inside AuthProvider: the impersonated one while acting as another. */
export function useCurrentUser(): CurrentUser {
  const user = use(CurrentUserContext);
  if (!user) throw new Error('useCurrentUser must be used inside an AuthProvider.');
  return user;
}
