import { ErrorResponse, type User, UserManager } from 'oidc-client-ts';
import type { AppConfig } from '@/config';

type OidcSettings = AppConfig['oidc'];

/** The token is renewed when it has less than this left, in seconds. */
const renewalMargin = 60;

let current: { settings: OidcSettings; manager: UserManager | null } | null = null;
let renewal: Promise<User | null> | null = null;

/** The sign-in of this environment by Authentik, or null when its config.js gives none: in local, the
    API signs in its own fictitious user. The same settings give the same manager. Outside React, for
    apiFetch to read the token. */
export function setUpOidc(settings: OidcSettings): UserManager | null {
  if (current && current.settings === settings) return current.manager;
  const home = `${window.location.origin}/`;
  const manager = settings
    ? new UserManager({
        authority: settings.authority,
        client_id: settings.clientId,
        redirect_uri: home,
        post_logout_redirect_uri: home,
        // profile carries the groups of the user; offline_access gives the refresh token.
        scope: 'openid profile email offline_access',
        // Renewed on demand by getAccessToken, the only one to use the refresh token.
        automaticSilentRenew: false,
      })
    : null;
  current = { settings, manager };
  renewal = null;
  return manager;
}

/** The token to send to the API, renewed when it is about to expire. Undefined when there is none, or
    when Authentik has ended the session: the API then answers 401. Throws when Authentik cannot be
    reached and the token has expired: like a lost network, not like an expired session. */
export async function getAccessToken(): Promise<string | undefined> {
  const manager = current?.manager;
  if (!manager) return undefined;
  const user = await manager.getUser();
  if (!user) return undefined;
  if (user.expires_in === undefined || user.expires_in > renewalMargin) return user.access_token;

  const stillValid = user.expired ? undefined : user.access_token;
  if (!user.refresh_token) return stillValid;
  try {
    // One renewal for all the calls waiting for it: a refresh token may serve only once.
    renewal ??= manager.signinSilent().finally(() => {
      renewal = null;
    });
    return (await renewal)?.access_token;
  } catch (error) {
    if (stillValid || error instanceof ErrorResponse) return stillValid;
    throw error;
  }
}
