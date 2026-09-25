import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Bot-message renderer for the dashboard live preview. Mirror of
// apps/widget-host/src/BotMessage.tsx (separate npm package, so no shared
// import) — keep the two in sync.
// Links (markdown links and bare URLs — remark-gfm autolinks the latter)
// render as a small clickable card that opens in a new tab, instead of a raw
// URL wrapping across three lines.

const hostOf = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// Text to show when the link's own label is just the URL itself
const labelFor = (href: string, text: string) => {
  const raw = text.trim();
  if (raw && raw !== href && !/^https?:\/\//i.test(raw)) return raw;
  const host = hostOf(href);
  try {
    const u = new URL(href);
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '');
    const last = path.split('/').filter(Boolean).pop();
    // e.g. "figma.com · Internal-Bot"; falls back to the host alone
    return last && last.length <= 40 ? `${host} · ${last.replace(/[-_]+/g, ' ')}` : host;
  } catch {
    return host || href;
  }
};

function LinkCard({ href, children }: { href?: string; children?: React.ReactNode }) {
  if (!href) return <>{children}</>;
  const text = typeof children === 'string' ? children : Array.isArray(children) ? children.join('') : '';
  const isWeb = /^https?:\/\//i.test(href);
  if (!isWeb) {
    if (/^(mailto|tel):/i.test(href)) {
      return <a href={href} className="underline underline-offset-2 opacity-90 hover:opacity-100">{children}</a>;
    }
    // Relative or malformed target (e.g. the model wrote [Link](Link)) —
    // never navigate the host page somewhere random; show the text only.
    return <span className="opacity-80">{children}</span>;
  }
  const label = labelFor(href, text);
  const host = hostOf(href);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={href}
      className="group flex w-fit max-w-full items-center gap-2.5 mt-2 mb-1 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 active:bg-white/25 px-3 py-2 text-xs no-underline transition-colors cursor-pointer"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      </span>
      <span className="min-w-0 flex flex-col leading-tight text-left">
        <span className="truncate font-medium">{label}</span>
        {label !== host && host && <span className="truncate opacity-60">{host}</span>}
      </span>
      <svg className="shrink-0 opacity-50 group-hover:opacity-90" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        <polyline points="15 3 21 3 21 9" />
        <line x1="10" y1="14" x2="21" y2="3" />
      </svg>
    </a>
  );
}

export default function BotMessage({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <p className="my-1">{children}</p>,
        ul: ({ children }) => <ul className="list-disc ml-4 my-1">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal ml-4 my-1">{children}</ol>,
        li: ({ children }) => <li className="my-0.5">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
        code: ({ children }) => <code className="bg-white/10 px-1 py-0.5 rounded text-xs">{children}</code>,
        pre: ({ children }) => <pre className="bg-white/10 p-2 rounded my-1 overflow-x-auto text-xs">{children}</pre>,
        a: ({ href, children }) => <LinkCard href={href}>{children}</LinkCard>,
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
