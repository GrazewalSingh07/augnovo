import AugnovoChat from './AugnovoChat';

export default function App() {
  return (
    <>
      <header style={{ background: '#1a1a2e', color: 'white', padding: '20px 40px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 style={{ fontSize: 18, fontWeight: 700 }}>YourCompany</h1>
      </header>

      <main style={{ maxWidth: 800, margin: '80px auto', textAlign: 'center', padding: '0 20px', fontFamily: 'system-ui, sans-serif' }}>
        <h2 style={{ fontSize: 42, fontWeight: 800, marginBottom: 16 }}>Welcome to our platform</h2>
        <p style={{ fontSize: 18, color: '#666', lineHeight: 1.6 }}>
          This React demo shows how to embed an Augnovo chatbot.
        </p>
      </main>

      <AugnovoChat />
    </>
  );
}
