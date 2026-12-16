import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const authority = 'https://auth.example.test/application/o/app/';

const member = {
  id: 'alice',
  name: 'Alice Martin',
  email: 'alice@example.test',
  roles: ['membre'],
  permissions: ['Contact.Send'],
  impersonatedBy: null,
};

/** A simulated Authentik, which signs in at once: the pages it was asked for, in order. */
async function simulateAuthentik(page: Page): Promise<URL[]> {
  const asked: URL[] = [];
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.__APP_CONFIG__ = ${JSON.stringify({ environment: 'staging', oidc: { authority, clientId: 'app' } })};`,
    }),
  );
  await page.route('https://auth.example.test/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname.endsWith('/openid-configuration')) {
      return route.fulfill({
        headers,
        json: {
          issuer: authority,
          authorization_endpoint: `${authority}authorize/`,
          token_endpoint: `${authority}token/`,
          end_session_endpoint: `${authority}end-session/`,
        },
      });
    }
    if (url.pathname.endsWith('/token/')) {
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: authority, sub: 'alice', aud: 'app', iat: now, exp: now + 300 };
      const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      return route.fulfill({
        headers,
        json: {
          access_token: 'token-of-alice',
          refresh_token: 'refresh-of-alice',
          id_token: `${part({ alg: 'none' })}.${part(claims)}.`,
          token_type: 'Bearer',
          expires_in: 300,
        },
      });
    }
    asked.push(url);
    const back = new URL(
      url.searchParams.get('redirect_uri') ??
        url.searchParams.get('post_logout_redirect_uri') ??
        '',
    );
    if (url.pathname.endsWith('/authorize/')) back.searchParams.set('code', 'code');
    const state = url.searchParams.get('state');
    if (state) back.searchParams.set('state', state);
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
    });
  });
  // As the API does: no user without the token.
  await page.route('**/api/me', (route) =>
    route.request().headers().authorization === 'Bearer token-of-alice'
      ? route.fulfill({ json: member })
      : route.fulfill({ status: 401, json: {} }),
  );
  return asked;
}

test('signs in, comes back to the page asked for, then signs out', async ({ page }) => {
  const asked = await simulateAuthentik(page);
  await page.goto('/contact?subject=bug');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();

  await expect(page.getByRole('combobox', { name: 'Sujet' })).toContainText('Un problème');
  await expect(page).toHaveURL('/contact?subject=bug');
  expect(asked[0]?.searchParams.get('code_challenge_method')).toBe('S256');

  // A reload keeps the session of the tab.
  await page.reload();
  await page.getByRole('button', { name: 'Compte de Alice Martin' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();

  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  expect(asked[1]?.pathname).toContain('/end-session/');
  expect(asked[1]?.searchParams.get('id_token_hint')).toBeTruthy();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`sign-in page, without accessibility violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await simulateAuthentik(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
