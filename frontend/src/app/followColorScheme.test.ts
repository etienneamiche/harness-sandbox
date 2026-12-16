import { afterEach, describe, expect, it, vi } from 'vitest';
import { followColorScheme } from './followColorScheme';

function fakeScheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    change(next: boolean) {
      query.matches = next;
      for (const listener of listeners) listener();
    },
  };
}

describe('followColorScheme', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts in the scheme of the system', () => {
    fakeScheme(true);
    const root = document.createElement('html');
    followColorScheme(root);
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('follows its changes until it stops', () => {
    const scheme = fakeScheme(false);
    const root = document.createElement('html');
    const stop = followColorScheme(root);
    expect(root.classList.contains('dark')).toBe(false);

    scheme.change(true);
    expect(root.classList.contains('dark')).toBe(true);

    stop();
    scheme.change(false);
    expect(root.classList.contains('dark')).toBe(true);
  });
});
