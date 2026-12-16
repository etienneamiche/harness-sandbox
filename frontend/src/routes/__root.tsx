import { Toaster } from '@marblestudio/ui';
import { createRootRoute, Link, Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { UserMenu } from '@/app/auth/UserMenu';
import { useCan } from '@/app/auth/useCan';
import { useConfig } from '@/app/useConfig';
import { permissions } from '@/permissions';

export const Route = createRootRoute({ component: RootLayout });

const navLink =
  'rounded-md px-2 py-1 text-muted-foreground text-sm hover:text-foreground data-[status=active]:text-foreground data-[status=active]:font-semibold';

function RootLayout() {
  const { t } = useTranslation();
  const { environment } = useConfig();
  const canContact = useCan(permissions.contact.send);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <nav
          aria-label={t('nav.label')}
          className="mx-auto flex max-w-4xl items-center gap-4 px-6 py-3"
        >
          <span className="mr-auto font-semibold">{t('appName')}</span>
          <Link to="/" className={navLink}>
            {t('nav.home')}
          </Link>
          {canContact && (
            <Link to="/contact" className={navLink}>
              {t('nav.contact')}
            </Link>
          )}
          <UserMenu />
        </nav>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
        <Outlet />
      </main>
      <footer className="mx-auto w-full max-w-4xl px-6 py-4 text-muted-foreground text-sm">
        {t('footer.environment', { environment })}
      </footer>
      <Toaster containerLabel={t('toaster.label')} closeLabel={t('toaster.close')} />
    </div>
  );
}
