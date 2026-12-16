import { describe, expect, it } from 'vitest';
import { readConfig } from './config';
import './i18n/i18n';

describe('readConfig', () => {
  it('accepts a valid configuration', () => {
    const config = {
      environment: 'staging',
      oidc: { authority: 'https://auth.example.test/application/o/app/', clientId: 'app' },
    };
    expect(readConfig(config)).toEqual({ ok: true, config });
    expect(readConfig({ environment: 'local' }).ok).toBe(true);
  });

  it.each([
    ['oidc', undefined],
    ['oidc.authority', { authority: 'http://auth.example.test/', clientId: 'app' }],
    ['oidc.clientId', { authority: 'https://auth.example.test/', clientId: '' }],
  ])('requires the sign-in outside the local environment (%s)', (path, oidc) => {
    const invalid = readConfig({ environment: 'production', oidc });
    expect(!invalid.ok && invalid.issues).toEqual([
      { path, message: expect.stringMatching(/(invalide|Trop petit)/) },
    ]);
  });

  it('names the field at fault, in French', () => {
    const invalid = readConfig({ environment: 'moon' });
    expect(invalid.ok).toBe(false);
    expect(!invalid.ok && invalid.issues).toEqual([
      { path: 'environment', message: expect.stringMatching(/^Option invalide/) },
    ]);
  });

  it('refuses a missing configuration as a whole', () => {
    const missing = readConfig(undefined);
    expect(!missing.ok && missing.issues[0]?.path).toBe('');
  });
});
