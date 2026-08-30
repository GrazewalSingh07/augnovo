import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Logo from '@/components/ui/Logo';

// Placeholder privacy policy — mirrors GDPR-friendly SaaS conventions so the
// eventual counsel-reviewed version slots in without layout changes.

export default function Privacy() {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="border-b border-gray-100">
        <div className="max-w-3xl mx-auto flex items-center justify-between px-6 py-5">
          <Link to="/"><Logo size="md" /></Link>
          <Link to="/login" className="text-gray-400 hover:text-gray-700 flex items-center gap-1 text-sm">
            <ArrowLeft size={14} /> Back
          </Link>
        </div>
      </header>

      <article className="max-w-3xl mx-auto px-6 py-14">
        <p className="text-gray-400 text-xs uppercase tracking-wide font-medium mb-2">Last updated: 12 July 2026</p>
        <h1 className="text-4xl font-bold mb-6">Privacy Policy</h1>
        <p className="text-gray-600 leading-relaxed mb-10">
          This policy describes what data Augnovo collects, why, and what your rights are. If anything here is unclear, email <a href="mailto:hello@augnovo.com" className="text-accent hover:underline">hello@augnovo.com</a>.
        </p>

        <Section title="What we collect">
          <ul className="list-disc pl-5 space-y-1.5 text-gray-600">
            <li><b>Account</b>: name, email, optional phone, hashed password.</li>
            <li><b>Content you upload</b>: PDFs, documents, crawled pages, bot configuration.</li>
            <li><b>Conversations</b>: messages exchanged with your bots, plus session metadata (visitor ID, page URL, coarse country / device / browser).</li>
            <li><b>Payments</b>: billing details are processed by Stripe — we don't store card numbers.</li>
            <li><b>Product usage</b>: token counts, API calls, feature usage. Used for billing and improving the product.</li>
          </ul>
        </Section>

        <Section title="How we use it">
          To operate the service you signed up for — index your content, answer end-user questions, keep your account working, bill you, and respond to support requests. We don't sell your data. We don't use your content or your conversations to train models.
        </Section>

        <Section title="Sub-processors">
          We share data only with the vendors we need to run the service:
          <ul className="list-disc pl-5 space-y-1 text-gray-600 mt-2">
            <li><b>MongoDB Atlas</b> — primary data store.</li>
            <li><b>Amazon Web Services</b> (S3, SES) — file storage, transactional email.</li>
            <li><b>OpenRouter / Anthropic / Google</b> — LLM inference (content is processed for a response and not retained by them for training).</li>
            <li><b>Stripe</b> — payments.</li>
            <li><b>Twilio</b> — optional SMS notifications (only if you opt into a feature that uses it).</li>
          </ul>
        </Section>

        <Section title="Where data is stored">
          Primary storage is MongoDB Atlas (currently in the region configured for your cluster). Backups are retained for 30 days. Encrypted in transit (TLS) and at rest.
        </Section>

        <Section title="Retention">
          Bot content, conversations, and analytics are kept while your account is active. Archiving a bot disables it and removes it from your dashboard, but preserves all conversation history, leads, and analytics. When you delete your account or use the GDPR delete tool, we permanently remove your data. Historical billing records are retained for tax and audit purposes.
        </Section>

        <Section title="Your rights">
          You can access, export, or delete data on end-users of your bot from the Privacy tab inside each bot. For data about your own account (as a bot creator), contact us at <a href="mailto:hello@augnovo.com" className="text-accent hover:underline">hello@augnovo.com</a> — we respond within 30 days. GDPR/CCPA rights apply where the law extends them to you.
        </Section>

        <Section title="Cookies">
          Augnovo's dashboard uses local storage to keep you signed in. The embeddable chat widget uses local storage on the customer's site to give returning visitors a stable anonymous visitor ID. No third-party ad-tracking cookies.
        </Section>

        <Section title="Children">
          Augnovo is not directed at children under 16. Don't create an account if you're under 16.
        </Section>

        <Section title="Changes to this policy">
          Material changes will be announced by email and shown at the top of this page before taking effect.
        </Section>

        <Section title="Contact">
          <a href="mailto:hello@augnovo.com" className="text-accent hover:underline">hello@augnovo.com</a>
        </Section>

        <div className="mt-16 pt-6 border-t border-gray-100 text-sm text-gray-500">
          See our <Link to="/terms" className="text-accent hover:underline">Terms of Service</Link>.
        </div>
      </article>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="text-gray-600 leading-relaxed">{children}</div>
    </section>
  );
}
