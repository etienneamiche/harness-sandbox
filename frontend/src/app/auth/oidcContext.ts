import { createContext } from 'react';

/** Signing in and out by Authentik: given by OidcProvider, null in an environment without it. */
export const OidcContext = createContext<{ signIn: () => void; signOut: () => void } | null>(null);
