import { z } from 'zod';

/** The configuration of an environment, written by public/config.js at deployment. */
const configSchema = z
  .object({
    environment: z.enum(['local', 'staging', 'production']),
    /** The sign-in by Authentik: the same issuer and client as MarbleStudio:Auth of the API
        (Authority, Audience). Neither is a secret. */
    oidc: z
      .object({ authority: z.url({ protocol: /^https$/ }), clientId: z.string().min(1) })
      .optional(),
  })
  .superRefine(({ environment, oidc }, context) => {
    // Only the API of the local environment signs in its own fictitious user.
    if (environment !== 'local' && !oidc) {
      context.addIssue({ code: 'invalid_type', expected: 'object', input: oidc, path: ['oidc'] });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

/** A problem in the configuration: the field at fault (empty for the whole file), and the
    message of zod, in the language set up by src/i18n/i18n.ts. */
export type ConfigIssue = { path: string; message: string };

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; issues: ConfigIssue[] };

declare global {
  interface Window {
    /** Set by public/config.js, before the app starts. */
    __APP_CONFIG__?: unknown;
  }
}

/** Checks the configuration; an invalid one lists what is wrong instead of starting half broken. */
export function readConfig(raw: unknown): ConfigResult {
  const parsed = configSchema.safeParse(raw);
  if (parsed.success) return { ok: true, config: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  };
}
