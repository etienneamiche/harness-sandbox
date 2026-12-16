import { Button } from '@marblestudio/ui';
import { useTranslation } from 'react-i18next';
import { useSessionExpired } from './session';
import { useSignInAgain } from './useSignInAgain';

/** The session expired while the app was open. The page stays as it is, for the user to copy what
    they were typing: signing in again leaves it. */
export function SessionExpiredBanner() {
  const { t } = useTranslation('app');
  const expired = useSessionExpired();
  const signInAgain = useSignInAgain();
  return (
    <div role="alert">
      {expired && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-destructive px-6 py-2 text-destructive-foreground text-sm">
          <p>{t('auth.sessionExpired.text')}</p>
          <Button variant="secondary" size="sm" onClick={signInAgain}>
            {t('auth.sessionExpired.action')}
          </Button>
        </div>
      )}
    </div>
  );
}
