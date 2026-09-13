// Add to app/layout.jsx (App Router) or pages/_app.jsx (Pages Router)
import Script from 'next/script';

export default function AugnovoChat() {
  return (
    <Script
      id="augnovo-loader"
      src="https://help-desk.chat.augnovo.com/loader.js"
      data-key="febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7"
      strategy="afterInteractive"
    />
  );
}
