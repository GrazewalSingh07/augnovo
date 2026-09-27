import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import api from '@/services/client';
import Button from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useUpdateProject } from '@/hooks/queries';

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n));

interface Props {
  projectId: string;
  monthlyCreditLimit?: number;
}

// Carve a slice of the account's monthly credits out for this project. The
// client portal shows consumption against THIS number (never the account
// total), and the project's bots pause when the slice is used up — which is
// what lets you bill your client per project.
export default function CreditAllocationSection({ projectId, monthlyCreditLimit = 0 }: Props) {
  const [value, setValue] = useState(String(monthlyCreditLimit || ''));
  const updateProject = useUpdateProject();
  const { toast } = useToast();

  useEffect(() => { setValue(String(monthlyCreditLimit || '')); }, [monthlyCreditLimit]);

  // Reuse the project token-usage endpoint to show consumption vs allocation
  const { data: usage } = useQuery({
    queryKey: ['project-token-usage', projectId],
    queryFn: () => api.get(`/projects/${projectId}/token-usage`).then((r) => r.data),
  });
  const usedCredits = usage?.month?.credits || 0;

  const parsed = Math.max(0, Math.floor(Number(value) || 0));
  const isDirty = parsed !== (monthlyCreditLimit || 0);
  const percent = monthlyCreditLimit > 0 ? Math.min((usedCredits / monthlyCreditLimit) * 100, 100) : 0;

  const save = () => {
    updateProject.mutate(
      { id: projectId, data: { monthlyCreditLimit: parsed } },
      {
        onSuccess: () => toast(parsed > 0 ? `Allocated ${fmt(parsed)} credits/month to this project.` : 'Per-project credit cap removed.', 'success'),
        onError: (e: any) => toast(e.response?.data?.message || 'Failed to save allocation', 'error'),
      },
    );
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
          <Coins size={16} className="text-accent" />
        </div>
        <div>
          <h2 className="text-white text-base font-bold">Client credit allocation</h2>
          <p className="text-muted text-xs mt-0.5">
            Credits this project may use per month. The client portal shows consumption against this number — not your account total — and the project's bots pause when it runs out.
          </p>
        </div>
      </div>

      <div className="flex items-end gap-3 mt-4">
        <div className="flex-1 max-w-[240px]">
          <label className="text-muted text-xs block mb-1.5">Monthly credits (0 = no cap)</label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={value}
            // digits only, at most 6 (999,999 credits) — type="number" ignores maxLength
            onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="e.g. 30000"
            className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/50"
          />
        </div>
        {isDirty && (
          <Button size="sm" onClick={save} loading={updateProject.isPending}>Save</Button>
        )}
      </div>

      {monthlyCreditLimit > 0 && (
        <div className="mt-4 max-w-[420px]">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-muted">Used this month</span>
            <span className="text-white font-medium">{fmt(usedCredits)} / {fmt(monthlyCreditLimit)} ({Math.round(percent)}%)</span>
          </div>
          <div className="h-2 rounded-full bg-border overflow-hidden">
            <div
              className={`h-full rounded-full ${percent >= 90 ? 'bg-red-400' : percent >= 70 ? 'bg-yellow-400' : 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]'}`}
              style={{ width: `${Math.max(percent, 2)}%` }}
            />
          </div>
        </div>
      )}

      <p className="text-dim text-[11px] mt-4">
        Tip: top-ups are £10 = 18,000 credits — allocate what your client paid for, and raise it when they buy more.
      </p>
    </div>
  );
}
