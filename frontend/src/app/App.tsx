import { TooltipProvider } from '@marblestudio/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import type { AppConfig } from '@/config';
import { AuthProvider } from './auth/AuthProvider';
import { OidcProvider } from './auth/OidcProvider';
import { ConfigProvider } from './ConfigProvider';
import { makeRouter } from './router';

/** The providers, then the router. */
export function App({
  config,
  router: given,
}: {
  config: AppConfig;
  router?: ReturnType<typeof makeRouter>;
}) {
  const [router] = useState(() => given ?? makeRouter());
  // One cache for the whole app, kept across renders: the server data of TanStack Query.
  const [queryClient] = useState(() => new QueryClient());
  return (
    <ConfigProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <OidcProvider settings={config.oidc}>
            <AuthProvider>
              <RouterProvider router={router} />
            </AuthProvider>
          </OidcProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ConfigProvider>
  );
}
