import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Logo from '@/components/ui/Logo';

// Shared shell for the public legal pages (/terms, /privacy). Light theme on
// purpose — these are read by prospects and their lawyers, not by logged-in
// users, and they must be indexable: title + description are set per page.

export function LegalPage({ title, description, updated, children }: {
  title: string; description: string; updated: string; children: React.ReactNode;
}) {
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} · Augnovo`;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !meta;
    if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
    const prevDesc = meta.content;
    meta.content = description;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const createdCanonical = !canonical;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    const prevCanonical = canonical.href;
    canonical.href = window.location.origin + window.location.pathname;
    return () => {
      document.title = prev;
      if (created) meta!.remove(); else meta!.content = prevDesc;
      if (createdCanonical) canonical!.remove(); else canonical!.href = prevCanonical;
    };
  }, [title, description]);

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="border-b border-gray-100">
        <div className="max-w-3xl mx-auto flex items-center justify-between px-6 py-5">
          <Link to="/"><Logo size="md" /></Link>
          <nav className="flex items-center gap-5 text-sm text-gray-500">
            <Link to="/terms" className="hover:text-gray-900">Terms</Link>
            <Link to="/privacy" className="hover:text-gray-900">Privacy</Link>
            <Link to="/login" className="text-gray-400 hover:text-gray-700 flex items-center gap-1">
              <ArrowLeft size={14} /> Back
            </Link>
          </nav>
        </div>
      </header>
      <article className="max-w-3xl mx-auto px-6 py-14">
        <p className="text-gray-400 text-xs uppercase tracking-wide font-medium mb-2">Last updated: {updated}</p>
        <h1 className="text-4xl font-bold mb-6">{title}</h1>
        {children}
      </article>
      <footer className="border-t border-gray-100">
        <div className="max-w-3xl mx-auto px-6 py-8 text-xs text-gray-400 flex flex-wrap gap-x-5 gap-y-2">
          <span>© {new Date().getFullYear()} Augnovo</span>
          <Link to="/terms" className="hover:text-gray-700">Terms of Service</Link>
          <Link to="/privacy" className="hover:text-gray-700">Privacy Policy</Link>
          <a href="mailto:support@augnovo.com" className="hover:text-gray-700">support@augnovo.com</a>
        </div>
      </footer>
    </div>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mb-10 scroll-mt-24">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="text-gray-600 leading-relaxed space-y-3">{children}</div>
    </section>
  );
}

export const UL = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc pl-5 space-y-1.5">{children}</ul>
);

// Bracketed values counsel must fill before publishing. Rendered visibly so
// nobody ships the page with them left in.
export const Fill = ({ children }: { children: string }) => (
  <mark className="bg-yellow-100 text-yellow-900 px-1 rounded">[{children}]</mark>
);
