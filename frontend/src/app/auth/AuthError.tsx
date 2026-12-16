import { Alert, AlertDescription, AlertTitle, Button } from '@marblestudio/ui';
import { useTranslation } from 'react-i18next';
import { ApiStatusError } from './auth.queries';
import { getImpersonatedId, stopImpersonating } from './impersonation';
import { useSignInAgain } from './useSignInAgain';

/** Why the current user could not be read, and the way out: sign in, act as oneself again (the API
    refuses the impersonated user: 400, 403 or 501), or try again. */
export function AuthError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useTranslation('app');
  const signInAgain = useSignInAgain();
  const status = error instanceof ApiStatusError ? error.status : undefined;

  const reason =
    status === 401
      ? 'signedOut'
      : getImpersonatedId() && (status === 400 || status === 403 || status === 501)
        ? 'impersonationRefused'
        : 'failed';
  const action = {
    signedOut: signInAgain,
    impersonationRefused: stopImpersonating,
    failed: onRetry,
  }[reason];

  return (
    <Alert variant={reason === 'failed' ? 'destructive' : 'default'}>
      <AlertTitle>{t(`auth.${reason}.title`)}</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>{t(`auth.${reason}.text`)}</p>
        <Button variant="outline" className="w-fit" onClick={action}>
          {t(`auth.${reason}.action`)}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
