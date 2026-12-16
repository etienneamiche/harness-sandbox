import type { ReactNode } from 'react';
import type { AppConfig } from '@/config';
import { ConfigContext } from './configContext';

/** Gives the checked configuration to the app. */
export function ConfigProvider({ config, children }: { config: AppConfig; children: ReactNode }) {
  return <ConfigContext value={config}>{children}</ConfigContext>;
}
