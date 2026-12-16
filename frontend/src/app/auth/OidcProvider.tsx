import type { User } from 'oidc-client-ts';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthProvider as OidcClientProvider, useAuth } from 'react-oidc-context';
import type { AppConfig } from '@/config';
import { forgetImpersonated } from './impersonation';
import { setUpOidc } from './oidc';
import { OidcContext } from './oidcContext';
import { SignInPage } from './SignInPage';

/** Signs the user in by Authentik before the app. Without settings (in local), the app opens at once:
    the API signs in its own fictitious user. */
export function OidcProvider({
  settings,
  children,
}: {
  settings: AppConfig['oidc'];
  children: ReactNode;
}) {
  const [manager] = useState(() => setUpOidc(settings));
  if (!manager) return children;
  return (
    <OidcClientProvider
      userManager={manager}
      // Authentik comes back to the home page: elsewhere, code and state are parameters of the app.
      skipSigninCallback={window.location.pathname !== '/'}
      onSigninCallback={returnToPage}
    >
      <SignedIn>{children}</SignedIn>
    </OidcClientProvider>
  );
}

/** Back from Authentik: the page the user had asked for, without the parameters of the sign-in. They
    act as themselves: another user may have signed in. */
function returnToPage(user: User | undefined): void {
  forgetImpersonated();
  const page = typeof user?.state === 'string' ? user.state : '/';
  window.history.replaceState({}, '', page);
}

function SignedIn({ children }: { children: ReactNode }) {
  const { t } = useTranslation('app');
  const auth = useAuth();

  // A refused sign-in leaves its parameters in the URL: a reload would handle them a second time.
  const callbackFailed = auth.error?.source === 'signinCallback';
  useEffect(() => {
    if (callbackFailed) window.history.replaceState({}, '', '/');
  }, [callbackFailed]);

  const signIn = (source?: string) => {
    const { pathname, search, hash } = window.location;
    void auth.signinRedirect({
      state: `${pathname}${search}${hash}`,
      ...(source && { extraQueryParams: { source } }),
    });
  };
  const signOut = () => {
    forgetImpersonated();
    void auth.signoutRedirect();
  };

  const failure = auth.activeNavigator
    ? undefined
    : auth.error?.source === 'signoutRedirect'
      ? t('auth.signIn.signOutFailed')
      : auth.error && t('auth.signIn.failed');

  // Whoever was signed in once keeps the app on screen, with what they are typing: apiFetch tells when
  // the session has expired.
  if (auth.user) {
    return (
      <OidcContext value={{ signIn: () => signIn(), signOut }}>
        {failure && (
          <p
            role="alert"
            className="bg-destructive px-6 py-2 text-center text-destructive-foreground text-sm"
          >
            {failure}
          </p>
        )}
        {children}
      </OidcContext>
    );
  }
  // The sign-in page stays while the browser leaves for Authentik: if it fails, the focus is still there.
  const signingIn = auth.activeNavigator === 'signinRedirect';
  if (auth.isLoading && !signingIn) {
    return (
      <main className="grid min-h-dvh content-center px-6 py-8">
        <p role="status" className="text-center text-muted-foreground">
          {t(
            auth.activeNavigator === 'signoutRedirect'
              ? 'auth.signIn.signingOut'
              : 'auth.signIn.signingIn',
          )}
        </p>
      </main>
    );
  }
  return <SignInPage pending={signingIn} failure={failure} onSignIn={signIn} />;
}
