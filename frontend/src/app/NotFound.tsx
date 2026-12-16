import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

export function NotFound() {
  const { t } = useTranslation('app');
  return (
    <div className="grid gap-3">
      <h1 className="font-semibold text-2xl">{t('notFound.title')}</h1>
      <Link to="/" className="text-primary underline underline-offset-4">
        {t('notFound.home')}
      </Link>
    </div>
  );
}
