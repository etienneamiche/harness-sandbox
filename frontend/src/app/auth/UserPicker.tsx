import { Button, Input, Label } from '@marblestudio/ui';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiStatusError, useUserSearch } from './auth.queries';
import { startImpersonating } from './impersonation';
import { useCurrentUser } from './useCurrentUser';

/** Searches the directory of the API; a click on a user acts as this user. */
export function UserPicker() {
  const { t } = useTranslation('app');
  const { id: currentId } = useCurrentUser();
  const inputId = useId();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  // One search when the typing pauses, not one per letter.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const found = useUserSearch(search);
  const users = found.data?.filter((user) => user.id !== currentId) ?? [];
  const noDirectory = found.error instanceof ApiStatusError && found.error.status === 501;

  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid gap-2">
        <Label htmlFor={inputId}>{t('auth.impersonation.search')}</Label>
        <Input
          id={inputId}
          type="search"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {!found.error && users.length > 0 && (
        <ul
          aria-label={t('auth.impersonation.users')}
          className="grid max-h-72 gap-1 overflow-y-auto p-1"
        >
          {users.map((user) => (
            <li key={user.id}>
              <Button
                variant="ghost"
                className="h-auto w-full justify-start py-2"
                onClick={() => startImpersonating(user.id)}
              >
                <span className="grid min-w-0 text-left">
                  <span className="truncate">{user.name}</span>
                  <span className="truncate font-normal text-muted-foreground">
                    {user.email ?? user.id}
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {found.isPending && t('auth.impersonation.searching')}
        {found.isSuccess && users.length === 0 && t('auth.impersonation.none')}
        {found.error &&
          t(noDirectory ? 'auth.impersonation.noDirectory' : 'auth.impersonation.failed')}
      </p>
    </div>
  );
}
