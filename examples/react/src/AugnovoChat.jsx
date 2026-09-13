// AugnovoChat.jsx — add <AugnovoChat /> anywhere in your app (e.g. App.jsx)
import { useEffect } from 'react';

export default function AugnovoChat() {
  useEffect(() => {
    if (document.getElementById('augnovo-loader')) return;
    const s = document.createElement('script');
    s.id = 'augnovo-loader';
    s.src = 'https://help-desk.chat.augnovo.com/loader.js';
    s.setAttribute('data-key', 'febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7');
    document.body.appendChild(s);
    return () => {
      document.getElementById('augnovo-loader')?.remove();
      document.getElementById('__augnovo_launcher')?.remove();
      document.getElementById('__augnovo_bubble')?.remove();
    };
  }, []);
  return null;
}
