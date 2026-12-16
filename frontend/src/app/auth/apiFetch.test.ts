import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/server';
import { apiFetch } from './apiFetch';

vi.mock('./reloadPage', () => ({ reloadPage: vi.fn() }));

import { startImpersonating, stopImpersonating } from './impersonation';

afterEach(() => vi.unstubAllGlobals());

describe('apiFetch', () => {
  it('sends the impersonated user with each call, only while acting as another', async () => {
    const received: (string | null)[] = [];
    server.use(
      http.post('/api/things', ({ request }) => {
        received.push(request.headers.get('X-Impersonate-User'));
        // The headers of the generated client stay.
        expect(request.headers.get('Content-Type')).toBe('application/json');
        return HttpResponse.json({});
      }),
    );
    const call = () =>
      apiFetch('/api/things', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });

    await call();
    startImpersonating('alice');
    await call();
    stopImpersonating();
    await call();

    expect(received).toEqual([null, 'alice', null]);
  });

  it('gives any answer with its status, an empty body included', async () => {
    server.use(
      http.get('/api/things', () => HttpResponse.json({ title: 'No' }, { status: 422 })),
      http.delete('/api/things', () => new HttpResponse(null, { status: 204 })),
    );

    expect(await apiFetch('/api/things', { method: 'GET' })).toMatchObject({
      status: 422,
      data: { title: 'No' },
    });
    expect(await apiFetch('/api/things', { method: 'DELETE' })).toMatchObject({
      status: 204,
      data: {},
    });
  });

  it('takes the redirection of the proxy to the sign-in page for a 401', async () => {
    // What a browser gives for a redirection it was told not to follow; Node gives the 302 itself.
    const fetch = vi.fn(async () => ({
      type: 'opaqueredirect',
      status: 0,
      headers: new Headers(),
    }));
    vi.stubGlobal('fetch', fetch);

    expect(await apiFetch('/api/me', { method: 'GET' })).toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({ redirect: 'manual' }));
  });
});
