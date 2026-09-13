import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import EmbedPage from './EmbedPage';
import ChatPage from './ChatPage';
import { getSlug } from './getSlug';
import './index.css';

// Capture beforeinstallprompt as early as possible — it can fire before React
// mounts, so a useEffect listener inside a component will miss it.
// Chrome 124+ fires this AFTER the first user interaction (click/keypress).
let _deferredInstallPrompt: Event | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredInstallPrompt = e;
});
export function getInstallPrompt() { return _deferredInstallPrompt; }
export function clearInstallPrompt() { _deferredInstallPrompt = null; }

// Wait for beforeinstallprompt to fire — useful when the user clicks "Install App"
// before Chrome has fired the event (Chrome 124+ fires it after user interaction,
// so the click itself may trigger it within milliseconds).
export function waitForInstallPrompt(timeoutMs = 3000): Promise<Event | null> {
  return new Promise((resolve) => {
    if (_deferredInstallPrompt) { resolve(_deferredInstallPrompt); return; }
    const handler = (e: Event) => {
      e.preventDefault();
      _deferredInstallPrompt = e;
      clearTimeout(timer);
      resolve(e);
    };
    window.addEventListener('beforeinstallprompt', handler, { once: true });
    const timer = setTimeout(() => {
      window.removeEventListener('beforeinstallprompt', handler);
      resolve(null);
    }, timeoutMs);
  });
}

function Root() {
  // If there's a slug (from subdomain or ?slug= param), render the chat page.
  // Otherwise fall through to the restricted screen.
  const slug = getSlug();
  if (slug) return <ChatPage />;

  return (
    <div className="h-screen flex items-center justify-center bg-gray-950">
      <div className="text-center max-w-md px-6">
        <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 flex items-center justify-center mx-auto mb-5">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
        </div>
        <h1 className="text-white text-xl font-bold mb-2">Access Restricted</h1>
        <p className="text-gray-400 text-sm leading-relaxed mb-6">This chatbot is only available on verified websites. It cannot be accessed directly through a browser.</p>
        <a href="https://augnovo.com" target="_blank" rel="noopener noreferrer" className="text-indigo-400 text-sm hover:underline">
          Learn more about Augnovo
        </a>
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/embed" element={<EmbedPage />} />
        <Route path="*" element={<Root />} />
      </Routes>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
