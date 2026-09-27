import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X, Sparkles, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '@/services/client';

type Offer = {
  _id: string;
  title: string;
  description: string;
  ctaText: string;
  ctaUrl: string;
  style: 'promo' | 'info' | 'success' | 'warning';
  couponCode?: string;
};

const STYLE_MAP = {
  promo:   { bg: 'bg-gradient-to-r from-purple-600/20 via-indigo-600/20 to-purple-600/20', border: 'border-purple-500/30', text: 'text-purple-200', cta: 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-purple-500', icon: 'text-purple-400' },
  info:    { bg: 'bg-blue-600/10', border: 'border-blue-500/30', text: 'text-blue-200', cta: 'bg-blue-600 hover:bg-blue-500', icon: 'text-blue-400' },
  success: { bg: 'bg-green-600/10', border: 'border-green-500/30', text: 'text-green-200', cta: 'bg-green-600 hover:bg-green-500', icon: 'text-green-400' },
  warning: { bg: 'bg-yellow-600/10', border: 'border-yellow-500/30', text: 'text-yellow-200', cta: 'bg-yellow-600 hover:bg-yellow-500', icon: 'text-yellow-400' },
};

function isDismissed(id: string) {
  return localStorage.getItem(`offer-dismissed:${id}`) === '1';
}
function dismiss(id: string) {
  localStorage.setItem(`offer-dismissed:${id}`, '1');
}

export default function OfferBanner() {
  const nav = useNavigate();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const { data: offers = [] } = useQuery<Offer[]>({
    queryKey: ['active-offers'],
    queryFn: () => api.get('/offers/active').then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const visible = offers.filter(o => !isDismissed(o._id) && !dismissed.has(o._id));
  if (visible.length === 0) return null;

  // Show only the most recent active offer
  const offer = visible[0];
  const s = STYLE_MAP[offer.style] || STYLE_MAP.promo;

  const handleDismiss = () => {
    dismiss(offer._id);
    setDismissed(prev => new Set([...prev, offer._id]));
  };

  const handleCta = () => {
    const url = offer.ctaUrl || '/billing?scrollToPlans=1';
    if (url.startsWith('http')) {
      window.open(url, '_blank', 'noopener');
    } else {
      nav(url);
    }
  };

  return (
    <div className={`${s.bg} border ${s.border} rounded-xl px-4 py-3 flex items-center gap-3 mb-5`}>
      <Sparkles size={16} className={`${s.icon} shrink-0`} />

      <div className="flex-1 min-w-0">
        <span className={`${s.text} text-sm font-semibold`}>{offer.title}</span>
        {offer.description && (
          <span className="text-white/50 text-sm ml-2">{offer.description}</span>
        )}
        {offer.couponCode && (
          <span className="ml-2 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-white/70">{offer.couponCode}</span>
        )}
      </div>

      <button
        onClick={handleCta}
        className={`${s.cta} text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0 transition-colors`}
      >
        {offer.ctaText}
        <ArrowRight size={12} />
      </button>

      <button onClick={handleDismiss} className="text-white/30 hover:text-white/70 transition-colors shrink-0">
        <X size={14} />
      </button>
    </div>
  );
}
