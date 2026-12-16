import { Alert, AlertDescription, Button } from '@marblestudio/ui';
import { useTranslation } from 'react-i18next';

/** The first page of a user who is not signed in. The passwords are typed at Authentik, never here. */
export function SignInPage({
  pending,
  failure,
  onSignIn,
}: {
  pending: boolean;
  failure: string | undefined;
  onSignIn: (source?: string) => void;
}) {
  const { t } = useTranslation('app');
  const button = {
    // Not `disabled`, which would drop the focus.
    'aria-disabled': pending,
    className: 'aria-disabled:opacity-60',
  };
  const signIn = (source?: string) => {
    if (!pending) onSignIn(source);
  };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-6 px-6 py-8">
      <div className="grid gap-2 text-center">
        <h1 className="font-semibold text-2xl">{t('auth.signIn.title')}</h1>
        <p className="text-muted-foreground">{t('auth.signIn.text')}</p>
      </div>
      {failure && (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3">
        <Button {...button} onClick={() => signIn()}>
          {t('auth.signIn.action')}
        </Button>
      </div>
      <p role="status" className="h-5 text-center text-muted-foreground text-sm">
        {pending && t('auth.signIn.signingIn')}
      </p>
    </main>
  );
}
