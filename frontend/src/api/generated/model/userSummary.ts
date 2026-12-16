
/**
 * A user as the front lists it: the directory search and the real user of an impersonation.
 */
export interface UserSummary {
  id: string;
  name: string;
  /** @nullable */
  email: string | null;
}
