import { useState, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, Loader, CheckCircle, XCircle, Search, ArrowRight } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import api from '@/services/client';
import { useEntitlements } from '@/hooks/useEntitlements';

interface CrawledPage {
  url: string;
  title: string;
  word_count: number;
  status: 'crawled' | 'failed';
  _id?: string;
  selected?: boolean;
}

interface WebsiteCrawlModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
  onComplete: () => void;
}

type Step = 'input' | 'crawling' | 'select' | 'indexing' | 'done';

export default function WebsiteCrawlModal({ open, onClose, botId, onComplete }: WebsiteCrawlModalProps) {
  const navigate = useNavigate();
  const { limits, plan } = useEntitlements();
  const planCap = limits?.pagesPerCrawl ?? 10;
  const pageOptions = useMemo(
    () => [10, 25, 50, 100].filter((n) => n <= planCap),
    [planCap],
  );
  const [step, setStep] = useState<Step>('input');
  const [url, setUrl] = useState('');
  const [maxPages, setMaxPages] = useState(Math.min(50, planCap));
  const [pages, setPages] = useState<CrawledPage[]>([]);
  const [progress, setProgress] = useState({ crawled: 0, total: 0 });
  const [currentUrl, setCurrentUrl] = useState('');
  const [indexProgress, setIndexProgress] = useState({ done: 0, total: 0 });
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const startCrawl = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/.+/.test(trimmed)) {
      setError('Enter a valid URL starting with https:// or http://');
      return;
    }
    setError('');
    setStep('crawling');
    setPages([]);
    setProgress({ crawled: 0, total: 0 });
    setCurrentUrl('');

    try {
      const apiBase = (api.defaults.baseURL || '/api').replace(/\/api$/, '');
      const token = localStorage.getItem('augnovo-auth')
        ? JSON.parse(localStorage.getItem('augnovo-auth')!).state?.token : '';

      abortRef.current = new AbortController();
      const res = await fetch(`${apiBase}/api/bots/${botId}/crawl`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ url: url.trim(), maxPages }),
        signal: abortRef.current.signal,
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      // Track terminal state locally — never read `step` from stale closure
      let terminalState: 'select' | 'input' | null = null;
      let terminalError = '';

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value);
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            if (data.type === 'page' && data.status === 'crawled') {
              setCurrentUrl(data.url);
              setPages(prev => [...prev, { ...data, selected: true }]);
            }
            if (data.type === 'progress') {
              setProgress({ crawled: data.crawled, total: data.total });
            }
            if (data.type === 'done') {
              terminalState = 'select';
            }
            if (data.type === 'error') {
              terminalError = data.message || 'Crawl failed';
              terminalState = 'input';
            }
          } catch {}
        }
      }

      // Apply terminal state after stream closes — avoids stale closure bug
      if (terminalState === 'input') {
        setError(terminalError);
        setStep('input');
      } else {
        setStep('select');
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Crawl failed');
        setStep('input');
      }
    }
  };

  const togglePage = (idx: number) => {
    setPages(prev => prev.map((p, i) => i === idx ? { ...p, selected: !p.selected } : p));
  };

  const selectAll = (selected: boolean) => {
    setPages(prev => prev.map(p => ({ ...p, selected })));
  };

  const indexSelected = async () => {
    // First get the page IDs from the backend
    const { data: savedPages } = await api.get(`/bots/${botId}/crawl/pages`);
    const selectedUrls = new Set(pages.filter(p => p.selected).map(p => p.url));
    const pageIds = savedPages.filter((p: any) => selectedUrls.has(p.url) && p.status === 'crawled').map((p: any) => p._id);

    if (!pageIds.length) return;

    setStep('indexing');
    setIndexProgress({ done: 0, total: pageIds.length });

    try {
      const { data } = await api.post(`/bots/${botId}/crawl/index`, { pageIds });
      setIndexProgress({ done: data.indexed, total: pageIds.length });
      setStep('done');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Indexing failed');
      setStep('select');
    }
  };

  const handleClose = () => {
    if (step === 'crawling') abortRef.current?.abort();
    setStep('input');
    setUrl('');
    setPages([]);
    setError('');
    if (step === 'done') onComplete();
    onClose();
  };

  const filteredPages = pages.filter(p =>
    !search || p.url.toLowerCase().includes(search.toLowerCase()) || p.title.toLowerCase().includes(search.toLowerCase())
  );

  const selectedCount = pages.filter(p => p.selected).length;

  return (
    <Modal open={open} onClose={handleClose} title="Crawl Website" size="lg">
      <div className="min-h-[300px]">

        {/* Step 1: URL Input */}
        {step === 'input' && (
          <div className="space-y-5">
            <p className="text-muted text-sm">Enter a website URL to crawl. We'll discover and extract content from all pages.</p>
            {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-lg">{error}</div>}
            <div>
              <label className="text-muted text-xs font-medium block mb-2">Website URL</label>
              <div className="flex gap-2">
                <div className="flex-1 relative">
                  <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input maxLength={500}
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none focus:border-accent"
                    onKeyDown={(e) => e.key === 'Enter' && startCrawl()}
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="text-muted text-xs font-medium block mb-2">Max Pages</label>
              <select
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                className="bg-input-bg border border-input-border rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-accent"
              >
                {pageOptions.map((n) => (
                  <option key={n} value={n}>{n} pages</option>
                ))}
              </select>
              <p className="text-dim text-[11px] mt-1.5">
                Your <span className="text-white">{plan?.name || 'Free'}</span> plan caps crawls at {planCap} pages.
                {planCap < 1000 && (
                  <button
                    type="button"
                    onClick={() => { onClose(); navigate('/billing'); }}
                    className="text-accent hover:underline ml-1"
                  >
                    Upgrade to crawl more.
                  </button>
                )}
              </p>
            </div>
            <div className="flex justify-end">
              <Button onClick={startCrawl} disabled={!url.trim()}>
                <Globe size={14} /> Start Crawling
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Crawling */}
        {step === 'crawling' && (
          <div className="flex flex-col items-center justify-center py-10 space-y-4 w-full">
            <Loader size={32} className="text-accent animate-spin" />
            <div className="text-center">
              <p className="text-white font-medium">Crawling {url}</p>
              <p className="text-muted text-sm mt-1">
                {progress.crawled} pages crawled{progress.total > progress.crawled ? `, ${progress.total - progress.crawled} remaining` : ''}
              </p>
            </div>

            {/* Current page being scraped */}
            {currentUrl && (
              <div className="w-full bg-surface border border-border rounded-lg px-3 py-2">
                <p className="text-dim text-[10px] uppercase tracking-wide mb-1">Now scraping</p>
                <p className="text-accent text-xs font-mono truncate">{currentUrl}</p>
              </div>
            )}

            {/* Recently crawled */}
            {pages.length > 0 && (
              <div className="w-full space-y-1 max-h-28 overflow-y-auto">
                {pages.slice(-8).reverse().map((p, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <CheckCircle size={10} className="text-green-400 shrink-0" />
                    <span className="truncate text-green-300 text-xs">{p.url}</span>
                  </div>
                ))}
              </div>
            )}

            <button onClick={() => { abortRef.current?.abort(); handleClose(); }} className="text-muted text-xs hover:text-white">
              Cancel
            </button>
          </div>
        )}

        {/* Step 3: Select Pages */}
        {step === 'select' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-muted text-sm">Found <span className="text-white font-medium">{pages.length}</span> pages. Select which to add to your knowledge base.</p>
              <div className="flex items-center gap-2">
                <button onClick={() => selectAll(true)} className="text-accent text-xs hover:underline">Select all</button>
                <span className="text-muted text-xs">|</span>
                <button onClick={() => selectAll(false)} className="text-muted text-xs hover:text-white">Deselect all</button>
              </div>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input maxLength={200}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pages..."
                className="w-full bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-accent"
              />
            </div>

            <div className="max-h-[300px] overflow-y-auto space-y-1 border border-border rounded-lg">
              {filteredPages.map((page, i) => {
                const realIdx = pages.indexOf(page);
                return (
                  <label
                    key={i}
                    className="flex items-start gap-3 px-3 py-2.5 hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={page.selected || false}
                      onChange={() => togglePage(realIdx)}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-white text-xs font-medium truncate">{page.title || page.url}</p>
                      <p className="text-muted text-[10px] truncate">{page.url}</p>
                    </div>
                    <span className="text-muted text-[10px] shrink-0">{page.word_count} words</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted text-xs">{selectedCount} of {pages.length} selected</span>
              <Button onClick={indexSelected} disabled={selectedCount === 0}>
                Index {selectedCount} Pages <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Indexing */}
        {step === 'indexing' && (
          <div className="flex flex-col items-center justify-center py-12 space-y-4">
            <Loader size={32} className="text-accent animate-spin" />
            <p className="text-white font-medium">Indexing pages...</p>
            <p className="text-muted text-sm">{indexProgress.done} of {indexProgress.total} pages indexed</p>
          </div>
        )}

        {/* Step 5: Done */}
        {step === 'done' && (
          <div className="flex flex-col items-center justify-center py-12 space-y-4">
            <CheckCircle size={40} className="text-green-400" />
            <p className="text-white font-medium">Website indexed successfully!</p>
            <p className="text-muted text-sm">{indexProgress.done} pages added to your knowledge base.</p>
            <Button onClick={handleClose}>Done</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
