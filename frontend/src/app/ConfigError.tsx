import { Alert, AlertDescription, AlertTitle } from '@marblestudio/ui';
import { useTranslation } from 'react-i18next';
import type { ConfigIssue } from '@/config';

/** Shown instead of the app when /config.js is missing or invalid. */
export function ConfigError({ issues }: { issues: ConfigIssue[] }) {
  const { t } = useTranslation('app');
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-8">
      <Alert variant="destructive">
        <AlertTitle>{t('configError.title')}</AlertTitle>
        <AlertDescription>
          <p>{t('configError.text')}</p>
          <ul className="list-disc pl-5">
            {issues.map(({ path, message }) => (
              <li key={`${path}:${message}`}>
                {t('configError.issue', { field: path || t('configError.wholeFile'), message })}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </Alert>
    </main>
  );
}
