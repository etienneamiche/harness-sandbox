import { defineConfig } from 'orval';

/** The API client, generated from the OpenAPI document the backend build writes: pnpm api:generate. */
export default defineConfig({
  api: {
    input: '../backend/openapi.json',
    output: {
      target: './src/api/generated',
      schemas: './src/api/generated/model',
      mode: 'tags-split',
      client: 'react-query',
      httpClient: 'fetch',
      // No header: the generated files do not depend on the app name or the date.
      // Every call goes through apiFetch: the impersonation header, and an expired session.
      override: {
        header: false,
        query: { version: 5 },
        mutator: { path: './src/app/auth/apiFetch.ts', name: 'apiFetch' },
      },
      clean: true,
    },
  },
});
