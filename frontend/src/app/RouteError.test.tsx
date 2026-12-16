import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RouteError } from './RouteError';

describe('RouteError', () => {
  it('explains the failure without its details, and lets the page try again', async () => {
    const reset = vi.fn();
    render(<RouteError error={new Error('TypeError at line 42')} reset={reset} />);

    expect(screen.getByText('Une erreur est survenue')).toBeVisible();
    expect(screen.queryByText(/line 42/)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
