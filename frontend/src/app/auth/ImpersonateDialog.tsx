import {
  Dialog,
  DialogContent,
  type DialogContentProps,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@marblestudio/ui';
import { useTranslation } from 'react-i18next';
import { UserPicker } from './UserPicker';

/** Chooses the user to act as. */
export function ImpersonateDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: DialogContentProps['onCloseAutoFocus'];
}) {
  const { t } = useTranslation('app');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('auth.impersonation.close')} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{t('auth.impersonation.title')}</DialogTitle>
          <DialogDescription>{t('auth.impersonation.help')}</DialogDescription>
        </DialogHeader>
        <UserPicker />
      </DialogContent>
    </Dialog>
  );
}
