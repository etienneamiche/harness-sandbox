import type { defaultNS, resources } from './i18n';

// Typed keys: a missing key does not compile.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)['fr'];
  }
}
