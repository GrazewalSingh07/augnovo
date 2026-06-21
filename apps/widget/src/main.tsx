import React from 'react';
import { createRoot } from 'react-dom/client';
import Widget from './Widget';
import './index.css';

function init() {
  const script = document.currentScript || document.querySelector('script[data-bot-id]');
  const botId = script?.getAttribute('data-bot-id');
  const apiKey = script?.getAttribute('data-api-key');
  const apiUrl = script?.getAttribute('data-api-url') || 'http://localhost:4000';

  if (!botId || !apiKey) {
    console.error('[Augnovo] data-bot-id and data-api-key are required');
    return;
  }

  const container = document.createElement('div');
  container.id = 'augnovo-widget-root';
  document.body.appendChild(container);

  createRoot(container).render(<Widget botId={botId} apiKey={apiKey} apiUrl={apiUrl} floating />);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
