import AugnovoChat from './AugnovoChat';

export default function App() {
  return (
    <>
      <header style={{ background: '#1a1a2e', color: 'white', padding: '20px 40px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 style={{ fontSize: 18, fontWeight: 700 }}>YourCompany</h1>
        <nav style={{ display: 'flex', gap: 24 }}>
          <a href="#" style={{ color: '#aaa', textDecoration: 'none', fontSize: 14 }}>Products</a>
          <a href="#" style={{ color: '#aaa', textDecoration: 'none', fontSize: 14 }}>Pricing</a>
          <a href="#" style={{ color: '#aaa', textDecoration: 'none', fontSize: 14 }}>Docs</a>
        </nav>
      </header>

      <main style={{ maxWidth: 800, margin: '80px auto', textAlign: 'center', padding: '0 20px' }}>
        <h2 style={{ fontSize: 42, fontWeight: 800, marginBottom: 16 }}>Welcome to our platform</h2>
        <p style={{ fontSize: 18, color: '#666', lineHeight: 1.6 }}>
          This React demo shows how to embed an Augnovo chatbot. The widget appears in the bottom-right corner.
        </p>
      </main>

      {/* ── Augnovo chat widget ── */}
      <AugnovoChat
        loaderUrl="https://help-desk.chat.augnovo.com/loader.js"
        apiKey="febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7"
        // position="bottom-left"
        // color="#6366f1"
      />
    </>
  );
}
