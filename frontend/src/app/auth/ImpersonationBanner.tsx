import { Button } from '@marblestudio/ui';
import { UserCogIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { stopImpersonating } from './impersonation';
import { useCurrentUser } from './useCurrentUser';

/** Says on every page that the user acts as another, with the way back. */
export function ImpersonationBanner() {
  const { t } = useTranslation('app');
  const { name, impersonatedBy } = useCurrentUser();
  if (!impersonatedBy) return null;
  return (
    <section
      aria-label={t('auth.impersonation.label')}
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-primary px-6 py-2 text-primary-foreground text-sm"
    >
      <p className="flex items-center gap-2">
        <UserCogIcon aria-hidden="true" className="size-4 shrink-0" />
        {t('auth.impersonation.banner', { name, realName: impersonatedBy.name })}
      </p>
      <Button variant="secondary" size="sm" onClick={stopImpersonating}>
        {t('auth.impersonation.stop')}
      </Button>
    </section>
  );
}
