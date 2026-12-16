import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { makeRouter } from '@/app/router';
import { server, testUser } from '@/test/server';

function renderAt(path: string, permissions: string[]) {
  server.use(http.get('/api/me', () => HttpResponse.json({ ...testUser, permissions })));
  const router = makeRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<App config={{ environment: 'local' }} router={router} />);
}

describe('contact permission', () => {
  it('shows the links to the form to a user who may send a message', async () => {
    renderAt('/', ['Contact.Send']);
    expect(await screen.findByRole('link', { name: 'Proposer une idée' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Contact' })).toBeVisible();
  });

  it('hides them from the others', async () => {
    renderAt('/', []);
    expect(await screen.findByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Proposer une idée' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Contact' })).toBeNull();
  });

  it('refuses the page to the others who follow a link', async () => {
    renderAt('/contact', []);
    expect(await screen.findByText('Accès refusé')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
  });
});
