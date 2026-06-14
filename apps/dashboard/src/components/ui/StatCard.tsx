import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  sub?: string;
  accent?: boolean;
}

export default function StatCard({ label, value, icon: Icon, sub, accent }: StatCardProps) {
  return (
    <div className={`bg-card border border-border rounded-xl p-5 flex flex-col gap-3 ${accent ? 'border-accent/30' : ''}`}>
      <div className="flex items-center justify-between">
        <p className="text-muted text-xs font-medium uppercase tracking-wide">{label}</p>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${accent ? 'bg-accent/20' : 'bg-white/5'}`}>
          <Icon size={15} className={accent ? 'text-accent' : 'text-muted'} />
        </div>
      </div>
      <div>
        <p className="text-white text-2xl font-bold leading-none">{value}</p>
        {sub && <p className="text-muted text-xs mt-1">{sub}</p>}
      </div>
    </div>
  );
}
