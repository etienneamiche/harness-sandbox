import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readConfig } from '@/config';
import { ConfigError } from './ConfigError';

describe('ConfigError', () => {
  it('says what is wrong, in French, for a field or the whole file', () => {
    const wrongField = readConfig({ environment: 'moon' });
    const missing = readConfig(undefined);
    if (wrongField.ok || missing.ok) throw new Error('both configurations must be invalid');
    render(<ConfigError issues={[...wrongField.issues, ...missing.issues]} />);

    expect(screen.getByText('Configuration invalide')).toBeVisible();
    expect(screen.getByText(/^environment : Option invalide/)).toBeVisible();
    expect(screen.getByText(/^le fichier entier : /)).toBeVisible();
  });
});
