import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { delay, HttpResponse, http } from 'msw';
import { User, UserManager } from 'oidc-client-ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server, testUser } from '@/test/server';
import { AuthProvider } from './AuthProvider';
import { apiFetch } from './apiFetch';
import { OidcProvider } from './OidcProvider';
import { setUpOidc } from './oidc';
import { UserMenu } from './UserMenu';

const authority = 'https://auth.example.test/application/o/app/';

// jsdom cannot leave the page: what Authentik would receive is checked here, the whole round trip in
// e2e/signIn.spec.ts.
const signinRedirect = vi.spyOn(UserManager.prototype, 'signinRedirect');
const signoutRedirect = vi.spyOn(UserManager.prototype, 'signoutRedirect');
beforeEach(() => {
  signinRedirect.mockReset().mockResolvedValue();
  signoutRedirect.mockReset().mockResolvedValue();
});
afterEach(() => {
  window.history.replaceState({}, '', '/');
  setUpOidc(undefined);
});

/** The tokens kept in this tab, as a sign-in leaves them. */
function signedIn({ expiresIn = 300, renewable = true } = {}) {
  const user = new User({
    access_token: 'token-1',
    refresh_token: renewable ? 'refresh-1' : undefined,
    token_type: 'Bearer',
    scope: 'openid profile email offline_access',
    profile: { sub: 'dev', iss: authority, aud: 'app', exp: 0, iat: 0 },
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  });
  sessionStorage.setItem(`oidc.user:${authority}:app`, user.toStorageString());
}

/** Authentik answers the renewals this way; gives the number of renewals asked. */
function answerRenewal(answer: () => Response | Promise<Response>) {
  const renewals = vi.fn(answer);
  server.use(
    http.get(`${authority}.well-known/openid-configuration`, () =>
      HttpResponse.json({ issuer: authority, token_endpoint: `${authority}token/` }),
    ),
    http.post(`${authority}token/`, renewals),
  );
  return renewals;
}

/** The API answers with the token it received. */
function echoToken() {
  server.use(
    http.get('/api/things', ({ request }) =>
      HttpResponse.json({ token: request.headers.get('Authorization') }),
    ),
  );
}

function renderApp(settings: { authority: string; clientId: string } | undefined) {
  render(
    <OidcProvider settings={settings}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <UserMenu />
          <button type="button" onClick={() => void apiFetch('/api/things', { method: 'GET' })}>
            Load
          </button>
        </AuthProvider>
      </QueryClientProvider>
    </OidcProvider>,
  );
}

const settings = { authority, clientId: 'app' };

describe('sign-in page', () => {
  it('signs in by Authentik, to come back to the page asked for', async () => {
    window.history.replaceState({}, '', '/contact?subject=bug');
    renderApp({ ...settings });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Se connecter' }));
    expect(signinRedirect).toHaveBeenCalledExactlyOnceWith({ state: '/contact?subject=bug' });
  });

  it('says when Authentik cannot be reached, and lets the user try again', async () => {
    let fail = (_: Error) => {};
    signinRedirect.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    renderApp({ ...settings });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Se connecter' }));

    // While the browser leaves: said, and a second click asks nothing more.
    expect(screen.getByRole('status')).toHaveTextContent('Connexion…');
    const button = screen.getByRole('button', { name: 'Se connecter' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(signinRedirect).toHaveBeenCalledOnce();

    fail(new TypeError('Failed to fetch'));
    expect(await screen.findByRole('alert')).toHaveTextContent("La connexion n'a pas abouti.");
    expect(screen.getByRole('button', { name: 'Se connecter' })).toHaveFocus();
  });

  it('says when Authentik refused, and does not handle its answer a second time', async () => {
    window.history.replaceState({}, '', '/?error=access_denied&state=unknown');
    renderApp({ ...settings });
    expect(await screen.findByRole('alert')).toHaveTextContent("La connexion n'a pas abouti.");
    expect(window.location.search).toBe('');
  });

  it('opens the page asked for after the sign-in, as oneself', async () => {
    window.history.replaceState({}, '', '/?code=code&state=state');
    sessionStorage.setItem('impersonated-user', 'alice');
    const signinCallback = vi
      .spyOn(UserManager.prototype, 'signinCallback')
      .mockResolvedValue({ state: '/contact?subject=bug' } as User);
    renderApp({ ...settings });
    expect(await screen.findByRole('button', { name: 'Compte de Dev Local' })).toBeVisible();
    expect(window.location.pathname + window.location.search).toBe('/contact?subject=bug');
    expect(sessionStorage.getItem('impersonated-user')).toBeNull();
    signinCallback.mockRestore();
  });

  it('is skipped in local, without settings: the API signs in its own user', async () => {
    renderApp(undefined);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Compte de Dev Local' }));
    expect(await screen.findByText('dev@example.test')).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Se déconnecter' })).toBeNull();
  });
});

describe('signed in', () => {
  it('sends the token to read the current user', async () => {
    signedIn();
    let token: string | null = null;
    server.use(
      http.get('/api/me', ({ request }) => {
        token = request.headers.get('Authorization');
        return HttpResponse.json(testUser);
      }),
    );
    renderApp({ ...settings });
    expect(await screen.findByRole('button', { name: 'Compte de Dev Local' })).toBeVisible();
    expect(token).toBe('Bearer token-1');
  });

  it('signs out by Authentik, and forgets the impersonated user', async () => {
    signedIn();
    sessionStorage.setItem('impersonated-user', 'alice');
    renderApp({ ...settings });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Compte de Dev Local' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Se déconnecter' }));
    expect(signoutRedirect).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('impersonated-user')).toBeNull();
  });

  it('says when the sign-out did not reach Authentik', async () => {
    signedIn();
    // As the library does: the tokens are forgotten first, then Authentik is asked.
    signoutRedirect.mockImplementation(async function (this: UserManager) {
      await this.removeUser();
      throw new TypeError('Failed to fetch');
    });
    renderApp({ ...settings });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Compte de Dev Local' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Se déconnecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Vous êtes déconnecté de cette app, mais/,
    );
    expect(screen.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  });

  it('keeps the page when the session expires, and signs in to come back to it', async () => {
    signedIn();
    server.use(http.get('/api/things', () => HttpResponse.json({}, { status: 401 })));
    renderApp({ ...settings });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Load' }));
    signinRedirect.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(await screen.findByRole('button', { name: 'Se reconnecter' }));

    expect(signinRedirect).toHaveBeenCalledExactlyOnceWith({ state: '/' });
    // Authentik was out of reach: the page is still there.
    expect(await screen.findByText(/^La connexion n'a pas abouti/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Load' })).toBeVisible();
  });
});

describe('token', () => {
  const call = () => apiFetch('/api/things', { method: 'GET' });

  it('is renewed once for the calls made together, before it expires', async () => {
    signedIn({ expiresIn: 30 });
    setUpOidc({ ...settings });
    const renewals = answerRenewal(async () => {
      await delay(20);
      return HttpResponse.json({
        access_token: 'token-2',
        refresh_token: 'refresh-2',
        token_type: 'Bearer',
        expires_in: 300,
      });
    });
    echoToken();

    const answers = [...(await Promise.all([call(), call()])), await call()];
    for (const answer of answers) {
      expect(answer).toMatchObject({ data: { token: 'Bearer token-2' } });
    }
    expect(renewals).toHaveBeenCalledOnce();
  });

  it('is not sent once Authentik has ended the session: the API asks to sign in', async () => {
    signedIn({ expiresIn: -10 });
    setUpOidc({ ...settings });
    answerRenewal(() => HttpResponse.json({ error: 'invalid_grant' }, { status: 400 }));
    echoToken();
    expect(await call()).toMatchObject({ data: { token: null } });
  });

  it('is still used until it expires when Authentik cannot renew it', async () => {
    signedIn({ expiresIn: 30 });
    setUpOidc({ ...settings });
    answerRenewal(() => HttpResponse.error());
    echoToken();
    expect(await call()).toMatchObject({ data: { token: 'Bearer token-1' } });
  });

  it('is a failure, not an expired session, when it has expired and Authentik is out of reach', async () => {
    signedIn({ expiresIn: -10 });
    setUpOidc({ ...settings });
    answerRenewal(() => HttpResponse.error());
    await expect(call()).rejects.toThrow();
  });

  it('is not renewed without a refresh token', async () => {
    signedIn({ expiresIn: 30, renewable: false });
    setUpOidc({ ...settings });
    echoToken();
    expect(await call()).toMatchObject({ data: { token: 'Bearer token-1' } });
  });
});
