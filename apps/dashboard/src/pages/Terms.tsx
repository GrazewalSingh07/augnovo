import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Logo from '@/components/ui/Logo';

// Placeholder terms — real legal copy should be reviewed by counsel before
// going into production. Structure here is intentionally close to standard
// SaaS ToS so the eventual rewrite can slot in without layout changes.

export default function Terms() {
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

      <article className="max-w-3xl mx-auto px-6 py-14 prose prose-slate">
        <p className="text-gray-400 text-xs uppercase tracking-wide font-medium mb-2">Last updated: 1 September 2026</p>
        <h1 className="text-4xl font-bold mb-6">Terms of Service</h1>
        <p className="text-gray-600 leading-relaxed mb-10">
          These Terms of Service ("Terms") govern your access to and use of Augnovo. By creating an account or using the service, you agree to these Terms.
        </p>

        <Section title="1. Your account">
          You must be at least 16 to create an account. You are responsible for keeping your credentials secure and for everything that happens under your account. If you're using Augnovo on behalf of an organization, you confirm you have authority to bind that organization to these Terms.
        </Section>

        <Section title="2. Your content and data">
          You own the content you upload (documents, crawled pages) and the conversations that flow through your bots. You grant us a limited license to process that content only to operate the service for you — build indexes, serve answers, compute analytics. We don't sell your data or use it to train models.
        </Section>

        <Section title="3. Acceptable use">
          You will not use Augnovo to build bots that deceive users, break the law, infringe on someone's rights, harass individuals, generate spam or malware, or attempt to exhaust our systems. We may suspend accounts that violate this.
        </Section>

        <Section title="4. Plans, billing, and cancellation">
          Paid plans renew automatically until cancelled. You can cancel at any time from your billing page — access continues to the end of the current period. Refunds are handled case-by-case. Prices may change with 30 days' notice.
        </Section>

        <Section title="5. Model outputs">
          Bots answer using large language models. Outputs can be wrong, outdated, or biased. Don't use Augnovo as a substitute for legal, medical, financial, or other professional advice. You're responsible for what your bot says to your users.
        </Section>

        <Section title="6. Availability and service changes">
          We aim for high uptime but do not guarantee it on Free or Starter plans. We may modify or discontinue features with reasonable notice. Enterprise agreements may include specific SLAs.
        </Section>

        <Section title="7. Termination">
          You can delete your account at any time from settings. We may terminate accounts that violate these Terms or that stay inactive for extended periods, with prior notice where practical.
        </Section>

        <Section title="8. Liability">
          Augnovo is provided "as is." To the maximum extent allowed by law, our aggregate liability is capped at the amount you paid us in the twelve months preceding the claim, or USD 100, whichever is greater.
        </Section>

        <Section title="9. Changes to these Terms">
          We may update these Terms as the service evolves. Material changes will be announced by email and shown on this page before taking effect.
        </Section>

        <Section title="10. Contact">
          Questions or concerns? Email <a href="mailto:support@augnovo.com " className="text-accent hover:underline">support@augnovo.com </a>.
        </Section>

        <div className="mt-16 pt-6 border-t border-gray-100 text-sm text-gray-500">
          See our <Link to="/privacy" className="text-accent hover:underline">Privacy Policy</Link> for how we handle your data.
        </div>
      </article>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <p className="text-gray-600 leading-relaxed">{children}</p>
    </section>
  );
}
