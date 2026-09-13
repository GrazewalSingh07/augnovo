import AugnovoChat from '../components/AugnovoChat';

export const metadata = { title: 'Augnovo — Next.js Demo' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <AugnovoChat />
      </body>
    </html>
  );
}
