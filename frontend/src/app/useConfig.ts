import { use } from 'react';
import type { AppConfig } from '@/config';
import { ConfigContext } from './configContext';

/** The checked configuration, inside ConfigProvider. */
export function useConfig(): AppConfig {
  const config = use(ConfigContext);
  if (!config) throw new Error('useConfig must be used inside a ConfigProvider.');
  return config;
}
