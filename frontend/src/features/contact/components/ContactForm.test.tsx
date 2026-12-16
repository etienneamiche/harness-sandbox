import { Toaster } from '@marblestudio/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { HttpResponse, http, type JsonBodyType } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/server';
import { ContactForm } from './ContactForm';

const url = '/api/contact/messages';

/** The form with its providers: a fresh query cache per test, and the notifications. */
function renderForm(subject?: 'bug') {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ContactForm subject={subject} />
      <Toaster containerLabel="Notifications" closeLabel="Fermer" />
    </QueryClientProvider>,
  );
}

/** The API answers with this status and body, and keeps the bodies it receives. */
function answer(status: number, body: JsonBodyType) {
  const received: unknown[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      received.push(await request.json());
      return HttpResponse.json(body, { status });
    }),
  );
  return received;
}

async function fillValidMessage() {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Nom' }), 'Ada');
  await user.type(screen.getByRole('textbox', { name: 'E-mail' }), 'ada@example.com');
  await user.type(
    screen.getByRole('textbox', { name: 'Message' }),
    'La page des factures est vide.',
  );
  await user.click(screen.getByRole('checkbox', { name: "J'accepte d'être recontacté" }));
  await user.click(screen.getByRole('button', { name: 'Envoyer' }));
}

describe('ContactForm', () => {
  it('shows each error on its field, without calling the API', async () => {
    const received = answer(200, {});
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));

    // Each field points to its message once the message is rendered.
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveAccessibleDescription(
        'Saisissez au moins 2 caractères.',
      );
      expect(screen.getByRole('combobox', { name: 'Sujet' })).toHaveAccessibleDescription(
        'Choisissez un sujet.',
      );
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveAccessibleDescription(
        'Dix caractères au moins. Écrivez au moins 10 caractères.',
      );
    });
    expect(received).toEqual([]);
  });

  it('sends the message to the API, then confirms', async () => {
    const received = answer(200, {
      id: '0193d9a2-5b7c-7000-8000-000000000001',
      receivedAt: '2026-12-11T10:00:00Z',
    });
    renderForm('bug');
    expect(screen.getByRole('combobox', { name: 'Sujet' })).toHaveTextContent('Un problème');

    await fillValidMessage();

    expect(await screen.findByText('Merci, votre message est envoyé.')).toBeInTheDocument();
    expect(received).toEqual([
      {
        name: 'Ada',
        email: 'ada@example.com',
        subject: 'Bug',
        message: 'La page des factures est vide.',
        consent: true,
      },
    ]);
  });

  it('disables the button while the message is sent', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(url, async () => {
        await released;
        return HttpResponse.json({}, { status: 200 });
      }),
    );
    renderForm('bug');

    await fillValidMessage();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled());
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled());
  });

  it('puts the validation errors of the API on their fields, and the others apart', async () => {
    answer(400, {
      title: 'One or more validation errors occurred.',
      status: 400,
      errors: { Name: ['Ce nom est refusé.'], '$.subject': ['Ce sujet est illisible.'] },
    });
    renderForm('bug');

    await fillValidMessage();

    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveAccessibleDescription(
        'Ce nom est refusé.',
      );
    });
    expect(await screen.findByText('Ce sujet est illisible.')).toBeInTheDocument();
    // Refused: the form keeps what was typed.
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Ada');
  });

  it('gives the reason of a refusal by a rule of the API', async () => {
    answer(422, {
      title: 'Les liens ne sont pas acceptés dans un message.',
      status: 422,
    });
    renderForm('bug');

    await fillValidMessage();

    expect(
      await screen.findByText('Les liens ne sont pas acceptés dans un message.'),
    ).toBeInTheDocument();
    expect(screen.queryByText("L'envoi a échoué. Réessayez dans un instant.")).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue(
      'La page des factures est vide.',
    );
  });

  it('says the message is refused to a user who lost the permission', async () => {
    answer(403, { title: 'Forbidden', status: 403 });
    renderForm('bug');

    await fillValidMessage();

    expect(await screen.findByText("Ce message n'a pas été accepté.")).toBeInTheDocument();
  });

  it('leaves an expired session to the banner, and keeps what was typed', async () => {
    const received = answer(401, {});
    renderForm('bug');

    await fillValidMessage();

    await waitFor(() => expect(received).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled());
    expect(screen.queryByText("L'envoi a échoué. Réessayez dans un instant.")).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Ada');
  });

  it('says the send failed when the API fails', async () => {
    answer(500, { title: 'An error occurred while processing your request.', status: 500 });
    renderForm('bug');

    await fillValidMessage();

    expect(
      await screen.findByText("L'envoi a échoué. Réessayez dans un instant."),
    ).toBeInTheDocument();
  });

  it('says the send failed when the network fails', async () => {
    server.use(http.post(url, () => HttpResponse.error()));
    renderForm('bug');

    await fillValidMessage();

    expect(
      await screen.findByText("L'envoi a échoué. Réessayez dans un instant."),
    ).toBeInTheDocument();
  });
});
