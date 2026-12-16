import type { UserSummary } from './userSummary';

/**
 * The current user as the front reads it (`GET /me` under the API group of the app, `/api/me` by
 * convention): the effective user, with sorted roles and permissions, and ImpersonatedBy,
 * the signed-in user while it impersonates the effective one, null otherwise.
 */
export interface CurrentUserResponse {
  id: string;
  name: string;
  /** @nullable */
  email: string | null;
  roles: string[];
  permissions: string[];
  impersonatedBy: null | UserSummary;
}
