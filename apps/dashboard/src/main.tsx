import React from 'react';
import ReactDOM from 'react-dom/client';
import QueryProvider from './providers/QueryProvider';
import { ToastProvider } from './components/ui/Toast';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryProvider>
    <ToastProvider>
      <App />
    </ToastProvider>
  </QueryProvider>
);
