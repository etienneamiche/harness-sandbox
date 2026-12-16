import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ConfigError } from './app/ConfigError';
import { followColorScheme } from './app/followColorScheme';
import { readConfig } from './config';
import './i18n/i18n';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

followColorScheme();

const result = readConfig(window.__APP_CONFIG__);

createRoot(root).render(
  <StrictMode>
    {result.ok ? <App config={result.config} /> : <ConfigError issues={result.issues} />}
  </StrictMode>,
);
