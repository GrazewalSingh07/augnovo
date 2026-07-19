import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import QueryProvider from './providers/QueryProvider';
import { ToastProvider } from './components/ui/Toast';
import App from './App';
import './index.css';

// No-ops when VITE_SENTRY_DSN is unset — safe for local dev.
if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || 0.1),
    release: import.meta.env.VITE_SENTRY_RELEASE,
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryProvider>
    <ToastProvider>
      <App />
    </ToastProvider>
  </QueryProvider>
);
