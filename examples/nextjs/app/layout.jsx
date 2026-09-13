import AugnovoChat from '../components/AugnovoChat';

export const metadata = { title: 'Augnovo — Next.js Demo' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}

        {/* ── Augnovo chat widget ── */}
        <AugnovoChat
          loaderUrl="https://help-desk.chat.augnovo.com/loader.js"
          apiKey="febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7"
          // position="bottom-left"
          // color="#6366f1"
        />
      </body>
    </html>
  );
}
