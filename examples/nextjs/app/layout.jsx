import AugnovoChat from '../components/AugnovoChat';

export const metadata = { title: 'Augnovo — Next.js Demo' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}

        {/* ── Augnovo chat widget ── */}
        <AugnovoChat
          loaderUrl="https://YOUR-BOT.chat.augnovo.com/loader.js"
          apiKey="YOUR_API_KEY"
          // position="bottom-left"
          // color="#6366f1"
        />
      </body>
    </html>
  );
}
