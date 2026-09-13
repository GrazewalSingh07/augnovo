import { useEffect } from 'react';

/**
 * Drop this component anywhere in your React app (e.g. in App.jsx).
 * It injects the Augnovo loader script once and cleans up on unmount.
 *
 * Props:
 *   loaderUrl  — e.g. "https://your-bot.chat.augnovo.com/loader.js"
 *   apiKey     — your bot's API key from the dashboard
 *   position   — "bottom-right" | "bottom-left" | "top-right" | "top-left"
 *   color      — hex string, e.g. "#6366f1"
 */
export default function AugnovoChat({ loaderUrl, apiKey, position, color }) {
  useEffect(() => {
    if (document.getElementById('augnovo-loader')) return;

    const s = document.createElement('script');
    s.id = 'augnovo-loader';
    s.src = loaderUrl;
    s.setAttribute('data-key', apiKey);
    if (position) s.setAttribute('data-position', position);
    if (color)    s.setAttribute('data-color', color);

    document.body.appendChild(s);

    return () => {
      // Remove the script and the injected widget elements on unmount
      document.getElementById('augnovo-loader')?.remove();
      document.getElementById('__augnovo_launcher')?.remove();
      document.getElementById('__augnovo_bubble')?.remove();
    };
  }, [loaderUrl, apiKey, position, color]);

  return null;
}
