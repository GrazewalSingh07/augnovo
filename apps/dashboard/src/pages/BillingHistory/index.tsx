import { FileDown } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import { usePayments } from '@/hooks/queries';

const STATUS_VARIANT: Record<string, 'green' | 'yellow' | 'red'> = {
  succeeded: 'green',
  pending: 'yellow',
  failed: 'red',
  refunded: 'yellow',
};

export default function BillingHistory() {
  const { data: payments = [], isLoading } = usePayments();

  return (
    <div className="px-4 md:px-7 py-4 md:py-5">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl font-bold text-white">Billing History</h1>
        <p className="text-muted text-sm mt-1 max-w-lg">
          View your payment history and download invoices.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
        <div className="min-w-[720px]">
        <div className="grid grid-cols-5 gap-4 px-6 py-4 border-b border-border">
          {['Date', 'Amount', 'Description', 'Status', 'Invoice'].map((col) => (
            <p key={col} className="text-xs font-semibold text-muted uppercase tracking-wider">{col}</p>
          ))}
        </div>

        {isLoading ? (
          <div className="px-6 py-8 text-center text-muted text-sm">Loading...</div>
        ) : payments.length === 0 ? (
          <div className="px-6 py-8 text-center text-muted text-sm">No payments yet.</div>
        ) : (
          payments.map((payment: any, i: number) => (
            <div
              key={payment._id}
              className={`grid grid-cols-5 gap-4 px-6 py-4 items-center ${i < payments.length - 1 ? 'border-b border-border' : ''}`}
            >
              <p className="text-sm text-muted">{new Date(payment.createdAt).toLocaleDateString()}</p>
              <p className="text-sm text-white font-semibold">£{(payment.amount / 100).toFixed(2)}</p>
              <p className="text-sm text-muted">{payment.description || '—'}</p>
              <div>
                <Badge variant={STATUS_VARIANT[payment.status] || 'yellow'}>{payment.status}</Badge>
              </div>
              <div>
                {payment.invoiceUrl ? (
                  <a
                    href={payment.invoiceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:text-accent/80 transition-colors flex items-center gap-1.5 text-xs font-medium"
                  >
                    <FileDown size={14} /> Download
                  </a>
                ) : (
                  <span className="text-dim text-xs">—</span>
                )}
              </div>
            </div>
          ))
        )}
        </div>{/* end min-w */}
        </div>{/* end overflow-x-auto */}
      </div>
    </div>
  );
}
