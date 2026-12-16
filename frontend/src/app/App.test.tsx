import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { makeRouter } from './router';

function renderAt(path: string) {
  const router = makeRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<App config={{ environment: 'local' }} router={router} />);
  return router;
}

describe('App', () => {
  it('opens on the home page, in its shell', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
    expect(screen.getByText('Environnement : local')).toBeVisible();
  });

  it('carries the subject in the URL to the contact form', async () => {
    const user = userEvent.setup();
    const router = renderAt('/');
    await user.click(await screen.findByRole('link', { name: 'Proposer une idée' }));
    expect(await screen.findByRole('combobox', { name: 'Sujet' })).toHaveTextContent('Une idée');
    expect(router.state.location.search).toEqual({ subject: 'idea' });
  });

  it('drops a subject that does not exist', async () => {
    renderAt('/contact?subject=spam');
    expect(await screen.findByRole('combobox', { name: 'Sujet' })).toHaveTextContent(
      'Choisir un sujet',
    );
  });

  it('says when a page does not exist', async () => {
    renderAt('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeVisible();
  });
});
