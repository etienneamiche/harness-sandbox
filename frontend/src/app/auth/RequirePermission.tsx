import { Alert, AlertDescription, AlertTitle } from '@marblestudio/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from './useCan';

/** A page for the users who hold a permission; the others, who followed a link, are told so. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('app');
  if (useCan(permission)) return children;
  return (
    <Alert className="max-w-xl">
      <AlertTitle>{t('auth.forbidden.title')}</AlertTitle>
      <AlertDescription>{t('auth.forbidden.text')}</AlertDescription>
    </Alert>
  );
}
