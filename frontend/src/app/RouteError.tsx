import { Alert, AlertDescription, AlertTitle, Button } from '@marblestudio/ui';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/** The error boundary of every route: an understandable message, never a stack trace. */
export function RouteError({ reset }: ErrorComponentProps) {
  const { t } = useTranslation('app');
  return (
    <Alert variant="destructive" className="max-w-xl">
      <AlertTitle>{t('routeError.title')}</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>{t('routeError.text')}</p>
        <Button variant="outline" className="w-fit" onClick={reset}>
          {t('routeError.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
