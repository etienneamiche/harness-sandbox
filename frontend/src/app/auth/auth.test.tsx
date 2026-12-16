import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { HttpResponse, http, type JsonBodyType } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server, testUser } from '@/test/server';
import { AuthProvider } from './AuthProvider';
import { apiFetch } from './apiFetch';
import { RequirePermission } from './RequirePermission';
import { reloadPage } from './reloadPage';
import { UserMenu } from './UserMenu';

vi.mock('./reloadPage', () => ({ reloadPage: vi.fn() }));
beforeEach(() => vi.mocked(reloadPage).mockClear());

const alice = { id: 'alice', name: 'Alice Martin', email: 'alice@example.test' };
const bob = { id: 'bob', name: 'Bob Durand', email: null };

/** A page of its own, for these tests not to depend on the routes of the app. */
function renderApp() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <UserMenu />
        <input aria-label="Draft" />
        <button type="button" onClick={() => void apiFetch('/api/things', { method: 'POST' })}>
          Save
        </button>
        <RequirePermission permission="Reports.Read">Reports</RequirePermission>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

/** /api/me answers with this status and body. */
function answerMe(status: number, body: JsonBodyType = {}) {
  server.use(http.get('/api/me', () => HttpResponse.json(body, { status })));
}

async function openPicker() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Compte de Dev Local' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Naviguer en tant que…' }));
  return user;
}

describe('current user', () => {
  it('shows the app to a signed-in user, with their name', async () => {
    renderApp();
    expect(await screen.findByRole('button', { name: 'Compte de Dev Local' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Impersonation en cours' })).toBeNull();
  });

  it('opens what needs a permission to the users who hold it', async () => {
    answerMe(200, { ...testUser, permissions: ['Reports.Read'] });
    renderApp();
    expect(await screen.findByText('Reports')).toBeVisible();
    expect(screen.queryByText('Accès refusé')).toBeNull();
  });

  it('refuses it to the others', async () => {
    answerMe(200, { ...testUser, permissions: [] });
    renderApp();
    expect(await screen.findByText('Accès refusé')).toBeVisible();
    expect(screen.queryByText('Reports')).toBeNull();
  });

  it('offers to sign in when the user is not signed in', async () => {
    answerMe(401);
    renderApp();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Se connecter' }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it.each([400, 403, 500, 501])('offers to try again when the API answers %i', async (status) => {
    answerMe(status);
    renderApp();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    answerMe(200, testUser);
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('button', { name: 'Compte de Dev Local' })).toBeVisible();
  });

  it('keeps what the user was typing when the session expires, and offers to sign in', async () => {
    server.use(http.post('/api/things', () => HttpResponse.json({}, { status: 401 })));
    renderApp();
    const user = userEvent.setup();
    const draft = await screen.findByRole('textbox', { name: 'Draft' });
    await user.type(draft, 'Un long texte');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await user.click(await screen.findByRole('button', { name: 'Se reconnecter' }));
    expect(reloadPage).toHaveBeenCalledOnce();
    expect(draft).toBeVisible();
    expect(draft).toHaveValue('Un long texte');
  });
});

describe('impersonation', () => {
  it('is not offered without the permission', async () => {
    answerMe(200, { ...testUser, permissions: [] });
    renderApp();
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Compte de Dev Local' }));
    expect(await screen.findByText('dev@example.test')).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Naviguer en tant que…' })).toBeNull();
  });

  it('searches the directory, without the current user, then acts as the chosen one', async () => {
    const searches: (string | null)[] = [];
    server.use(
      http.get('/api/users', ({ request }) => {
        const search = new URL(request.url).searchParams.get('search');
        searches.push(search);
        return HttpResponse.json(search === 'bob' ? [bob] : [alice, bob, testUser]);
      }),
    );
    renderApp();
    const user = await openPicker();
    const list = await screen.findByRole('list', { name: 'Utilisateurs trouvés' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un utilisateur' }), 'bob');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Alice/ })).toBeNull());
    expect(searches).toEqual(['', 'bob']);

    await user.click(screen.getByRole('button', { name: /Bob Durand/ }));
    expect(sessionStorage.getItem('impersonated-user')).toBe('bob');
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('says when the environment has no directory', async () => {
    server.use(http.get('/api/users', () => HttpResponse.json({}, { status: 501 })));
    renderApp();
    await openPicker();
    expect(
      await screen.findByText(
        "L'annuaire des utilisateurs n'est pas disponible dans cet environnement.",
      ),
    ).toBeVisible();
  });

  it('shows who the user acts as, with the way back', async () => {
    sessionStorage.setItem('impersonated-user', 'alice');
    answerMe(200, {
      ...alice,
      roles: ['membre'],
      permissions: [],
      impersonatedBy: { id: 'dev', name: 'Dev Local', email: null },
    });
    renderApp();
    const banner = await screen.findByRole('region', { name: 'Impersonation en cours' });
    expect(banner).toHaveTextContent(
      'Vous naviguez en tant que Alice Martin (connecté : Dev Local)',
    );

    await userEvent
      .setup()
      .click(within(banner).getByRole('button', { name: 'Revenir à mon compte' }));
    expect(sessionStorage.getItem('impersonated-user')).toBeNull();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it.each([400, 403, 501])('gives the way back when the API refuses it (%i)', async (status) => {
    sessionStorage.setItem('impersonated-user', 'gone');
    answerMe(status);
    renderApp();
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Revenir à mon compte' }));
    expect(sessionStorage.getItem('impersonated-user')).toBeNull();
    expect(reloadPage).toHaveBeenCalledOnce();
  });
});
