import { createContext } from 'react';
import type { AppConfig } from '@/config';

/** Holds the checked configuration: given by ConfigProvider, read by useConfig. */
export const ConfigContext = createContext<AppConfig | null>(null);
