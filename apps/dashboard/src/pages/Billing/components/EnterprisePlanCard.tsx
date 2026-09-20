import { useState } from 'react';
import { Check, Building2 } from 'lucide-react';
import SalesInquiryModal from './SalesInquiryModal';

const FEATURES = [
  '1.7M AI credits/month included',
  'Pay-as-you-go beyond the allowance',
  '25 bots & 25 projects',
  '2.5 GB knowledge storage',
  '100 knowledge sources',
  'Client portal & custom domain',
  '15 team members',
  'Advanced analytics',
];

// Enterprise is provisioned by the team (custom pricing, invoice billing) —
// this card makes the tier visible; the CTA opens the sales form instead of
// checkout. Keep the numbers in sync with the enterprise seed plan.
export default function EnterprisePlanCard() {
  const [showModal, setShowModal] = useState(false);

  return (
    <>
      <div className="relative rounded-2xl p-[1px] bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]">
        <div className="bg-card rounded-2xl px-5 md:px-8 py-6 md:py-7 flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
                <Building2 size={15} className="text-accent" />
              </div>
              <h3 className="text-white text-lg font-bold">Enterprise</h3>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent/10 text-accent-text border border-accent/20">
                Custom
              </span>
            </div>
            <p className="text-muted text-sm mb-4">
              For agencies and teams that outgrow fixed allowances — a monthly platform fee with a large included volume, then simple metered usage. Terms tailored to your deal.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
              {FEATURES.map((f) => (
                <div key={f} className="flex items-center gap-2 text-sm text-gray-300">
                  <Check size={14} className="text-accent shrink-0" /> {f}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:text-right shrink-0 lg:pl-6 lg:border-l lg:border-border">
            <p className="text-muted text-xs mb-1">Starting from</p>
            <p className="text-white text-3xl font-bold">£499<span className="text-muted text-sm font-normal">/mo + usage</span></p>
            <p className="text-dim text-xs mt-1 mb-4">Invoice billing · custom terms</p>
            <button
              onClick={() => setShowModal(true)}
              className="w-full lg:w-auto px-8 py-3 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity"
            >
              Talk to Sales
            </button>
          </div>
        </div>
      </div>

      <SalesInquiryModal open={showModal} onClose={() => setShowModal(false)} />
    </>
  );
}
