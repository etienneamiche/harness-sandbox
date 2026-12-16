import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthError } from './AuthError';
import { useCurrentUserQuery } from './auth.queries';
import { CurrentUserContext } from './currentUserContext';
import { ImpersonationBanner } from './ImpersonationBanner';
import { SessionExpiredBanner } from './SessionExpiredBanner';

/** Reads the current user before anything else, then gives it to the app. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation('app');
  const user = useCurrentUserQuery();
  // A failure after the first answer keeps the app on screen, with what the user is typing.
  if (user.data) {
    return (
      <CurrentUserContext value={user.data}>
        <div className="sticky top-0 z-40">
          <SessionExpiredBanner />
          <ImpersonationBanner />
        </div>
        {children}
      </CurrentUserContext>
    );
  }
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center px-6 py-8">
      {user.error ? (
        <AuthError error={user.error} onRetry={() => void user.refetch()} />
      ) : (
        <p role="status" className="text-center text-muted-foreground">
          {t('auth.loading')}
        </p>
      )}
    </main>
  );
}
