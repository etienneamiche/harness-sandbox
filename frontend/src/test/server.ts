import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import type { CurrentUserResponse } from '@/api/generated/model';
import { impersonatePermission } from '@/app/auth/impersonatePermission';
import { permissions } from '@/permissions';

/** The current user of the tests, who may do everything in the app, unless a test answers /api/me itself. */
export const testUser: CurrentUserResponse = {
  id: 'dev',
  name: 'Dev Local',
  email: 'dev@example.test',
  roles: ['admin'],
  permissions: [
    ...Object.values(permissions).flatMap((group) => Object.values(group)),
    impersonatePermission,
  ],
  impersonatedBy: null,
};

/** The API of the tests, simulated by MSW: testUser is signed in. Each test gives its other answers
    with server.use(); a request no test answers fails (vitest.setup.ts). */
export const server = setupServer(http.get('/api/me', () => HttpResponse.json(testUser)));
