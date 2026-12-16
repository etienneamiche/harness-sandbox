import '@testing-library/jest-dom/vitest';
import { toast } from '@marblestudio/ui';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetSession } from './src/app/auth/session';
import './src/i18n/i18n';
import { server } from './src/test/server';

// jsdom has no ResizeObserver, nor the pointer capture and scrolling that Radix popovers and the
// Select use.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

// A request no test answers is an error of MSW, which the app may catch and show like a real failure:
// it fails the test too, after it.
const unhandled: string[] = [];
server.events.on('request:unhandled', ({ request }) => {
  unhandled.push(`${request.method} ${request.url}`);
});

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  cleanup();
  // The notifications live outside React: without this, the next test would show them again.
  toast.dismiss();
  server.resetHandlers();
  sessionStorage.clear();
  resetSession();
  const requests = unhandled.splice(0);
  if (requests.length > 0) throw new Error(`No handler answered: ${requests.join(', ')}`);
});

afterAll(() => {
  server.close();
});
