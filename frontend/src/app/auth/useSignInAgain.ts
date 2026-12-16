import { use } from 'react';
import { OidcContext } from './oidcContext';
import { reloadPage } from './reloadPage';

/** What to do when the API no longer knows the user: sign in by Authentik, which comes back to this
    page. Without it (in local), load the page again. */
export function useSignInAgain(): () => void {
  return use(OidcContext)?.signIn ?? reloadPage;
}
