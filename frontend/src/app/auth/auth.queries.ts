import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getCurrentUser, searchUsers } from '@/api/generated';
import type { CurrentUserResponse, UserSummary } from '@/api/generated/model';

/** The signed-in user, or the impersonated one, with its permissions. */
export type CurrentUser = CurrentUserResponse;
export type { UserSummary };

/** An answer of the API that is not the expected one, with its status. */
export class ApiStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`the API answered ${status}`);
    this.status = status;
  }
}

/** The current user. TanStack Query reads it again when the window gets the focus back: the
    permissions follow the API, and an expired session shows without waiting for an action. */
export function useCurrentUserQuery() {
  return useQuery({
    queryKey: ['current-user'],
    queryFn: async ({ signal }): Promise<CurrentUser> => {
      const response = await getCurrentUser({ signal });
      if (response.status !== 200) throw new ApiStatusError(response.status);
      return response.data;
    },
    // The error page has its own button to try again.
    retry: false,
  });
}

/** The users to act as, by identifier, name or email. */
export function useUserSearch(search: string) {
  return useQuery({
    queryKey: ['users', search],
    queryFn: async ({ signal }): Promise<UserSummary[]> => {
      const response = await searchUsers({ search }, { signal });
      if (response.status !== 200) throw new ApiStatusError(response.status);
      return response.data;
    },
    retry: false,
    // The list stays on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
}
