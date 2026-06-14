import { ArrowLeft, FileDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Badge from '@/components/ui/Badge';
import { INVOICES } from '@/constants/billingHistory';
import type { Invoice } from '@/constants/billingHistory';

const STATUS_VARIANT: Record<Invoice['status'], 'green' | 'yellow' | 'red'> = {
  Paid: 'green',
  Pending: 'yellow',
  Failed: 'red',
};

const COLUMNS = ['Invoice ID', 'Date', 'Amount', 'Status', 'Download'] as const;

export default function BillingHistory() {
  const navigate = useNavigate();

  return (
    <div className="p-8 max-w-[1200px] mx-auto">
      {/* Header */}
      <div className="mb-8">
        <button onClick={() => navigate(-1)} className="text-muted hover:text-white mb-2 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-2xl font-bold text-white">Billing History</h1>
        <p className="text-muted text-sm mt-1 max-w-lg">
          Manage your subscription, view current usage, and upgrade your plan to unlock higher limits and advanced enterprise features.
        </p>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header row */}
        <div className="grid grid-cols-5 gap-4 px-6 py-4 border-b border-border">
          {COLUMNS.map((col) => (
            <p key={col} className="text-xs font-semibold text-muted uppercase tracking-wider">{col}</p>
          ))}
        </div>

        {/* Data rows */}
        {INVOICES.map((invoice, i) => (
          <div
            key={invoice.id}
            className={`grid grid-cols-5 gap-4 px-6 py-4 items-center ${i < INVOICES.length - 1 ? 'border-b border-border' : ''}`}
          >
            <p className="text-sm text-white">{invoice.id}</p>
            <p className="text-sm text-muted">{invoice.date}</p>
            <p className="text-sm text-white font-semibold">{invoice.amount}</p>
            <div>
              <Badge variant={STATUS_VARIANT[invoice.status]}>{invoice.status}</Badge>
            </div>
            <button className="text-muted hover:text-white transition-colors w-fit">
              <FileDown size={18} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
