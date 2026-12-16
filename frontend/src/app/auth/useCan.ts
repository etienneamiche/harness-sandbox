import { useCurrentUser } from './useCurrentUser';

/** Whether the current user holds a permission, to hide what it cannot do. The API refuses it
    anyway: hiding is for the user, not for security. */
export function useCan(permission: string): boolean {
  return useCurrentUser().permissions.includes(permission);
}
