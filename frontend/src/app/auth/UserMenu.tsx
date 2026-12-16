import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@marblestudio/ui';
import { ChevronDownIcon, LogOutIcon, UserCogIcon } from 'lucide-react';
import { use, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImpersonateDialog } from './ImpersonateDialog';
import { impersonatePermission } from './impersonatePermission';
import { OidcContext } from './oidcContext';
import { useCan } from './useCan';
import { useCurrentUser } from './useCurrentUser';

/** Who is signed in, signing out, and "act as" for those who may. Acting as another never gives that permission:
    the way back is in the banner. */
export function UserMenu() {
  const { t } = useTranslation('app');
  const { name, email } = useCurrentUser();
  const canImpersonate = useCan(impersonatePermission);
  const oidc = use(OidcContext);
  const [choosing, setChoosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="sm" aria-label={t('auth.menu', { name })}>
            <span className="max-w-40 truncate">{name}</span>
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel className="grid">
            <span>{name}</span>
            {email && <span className="font-normal text-muted-foreground">{email}</span>}
          </DropdownMenuLabel>
          {canImpersonate && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setChoosing(true)}>
                <UserCogIcon aria-hidden="true" />
                {t('auth.impersonation.start')}
              </DropdownMenuItem>
            </>
          )}
          {oidc && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={oidc.signOut}>
                <LogOutIcon aria-hidden="true" />
                {t('auth.signOut')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ImpersonateDialog
        open={choosing}
        onOpenChange={setChoosing}
        // The menu item that opened it is gone: the focus goes back to the menu button.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      />
    </>
  );
}
