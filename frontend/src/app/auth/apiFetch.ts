import { getImpersonatedId } from './impersonation';
import { getAccessToken } from './oidc';
import { expireSession } from './session';

/** Every call of the generated client goes through here (orval.config.ts): it adds the token and the impersonated
    user, and notices that the session of the user has expired. */
export async function apiFetch<T>(url: string, options: RequestInit): Promise<T> {
  const headers = new Headers(options.headers);
  const impersonated = getImpersonatedId();
  if (impersonated) headers.set('X-Impersonate-User', impersonated);
  const token = await getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  // Without a session, the proxy redirects to the sign-in page, on another origin: following it would
  // fail like a lost network. Left as it is, the redirection says that the user must sign in again.
  const response = await fetch(url, { ...options, headers, redirect: 'manual' });
  if (response.type === 'opaqueredirect' || response.status === 401) {
    expireSession();
    return { data: {}, status: 401, headers: response.headers } as T;
  }

  const body = await response.text();
  return {
    data: body ? JSON.parse(body) : {},
    status: response.status,
    headers: response.headers,
  } as T;
}
