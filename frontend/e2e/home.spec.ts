import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/** The preview server has no backend: the answer of /api/me for a member of the app. */
const member = {
  id: 'alice',
  name: 'Alice Martin',
  email: 'alice@example.test',
  roles: ['membre'],
  permissions: ['Contact.Send'],
  impersonatedBy: { id: 'dev', name: 'Dev Local', email: null },
};

/** The critical path of the base: the home page, then the contact form and its errors, each
    checked by axe, in the light and the dark scheme of the theme. */
for (const colorScheme of ['light', 'dark'] as const) {
  test(`home and contact pages, without accessibility violations (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.route('**/api/me', (route) => route.fulfill({ json: member }));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
    // Acting as another user, for axe to check the banner too.
    await expect(page.getByRole('button', { name: 'Revenir à mon compte' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole('link', { name: 'Proposer une idée' }).click();
    await page.getByRole('button', { name: 'Envoyer' }).click();
    await expect(page.getByText('Saisissez au moins 2 caractères.')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
