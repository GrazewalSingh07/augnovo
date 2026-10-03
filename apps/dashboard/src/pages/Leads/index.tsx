import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, User, MessageSquare, ChevronLeft, ChevronRight, Bot, Lock } from 'lucide-react';
import api from '@/services/client';
import { useEntitlements } from '@/hooks/useEntitlements';

interface Lead {
  _id: string;
  bot: string;
  botName: string;
  sessionId: string;
  fields: Record<string, string>;
  createdAt: string;
  unread?: boolean;
}

interface LeadsResponse {
  leads: Lead[];
  total: number;
  page: number;
  pages: number;
}

function fieldValue(fields: Record<string, string>, ...keys: string[]) {
  for (const k of keys) {
    const hit = Object.entries(fields).find(([key]) => key.toLowerCase() === k);
    if (hit?.[1]) return hit[1];
  }
  return null;
}

export default function Leads() {
  const [page, setPage] = useState(1);
  const navigate = useNavigate();
  const { can, promptUpgrade } = useEntitlements();
  // A lead's conversation is opened (and marked read) from its bot's
  // "Leads & Chats" tab; rows here just take you there.
  const openLead = (lead: Lead) => navigate(`/bots/${lead.bot}?tab=leads`);
  const hasLeads = can('analytics');

  const { data, isLoading } = useQuery<LeadsResponse>({
    queryKey: ['leads-all', page],
    queryFn: () => api.get(`/bots/leads/all?page=${page}&limit=50`).then(r => r.data),
    enabled: hasLeads,
  });

  if (!hasLeads) {
    return (
      <div className="px-4 md:px-7 py-4 md:py-6 flex flex-col gap-6">
        <div>
          <h1 className="text-white text-xl font-bold">Leads</h1>
          <p className="text-muted text-sm mt-1">Contact details submitted by visitors across all your bots.</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-12 flex flex-col items-center gap-4 text-center">
          <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center">
            <Lock size={20} className="text-accent" />
          </div>
          <div>
            <p className="text-white font-semibold">Leads is a paid feature</p>
            <p className="text-muted text-sm mt-1">Upgrade to Starter or above to collect and view leads from your bots.</p>
          </div>
          <button
            onClick={() => promptUpgrade({ feature: 'analytics', label: 'Leads' })}
            className="mt-1 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white px-5 py-2 rounded-xl text-sm font-medium transition-colors"
          >
            Upgrade plan
          </button>
        </div>
      </div>
    );
  }

  const leads = data?.leads ?? [];

  return (
    <div className="px-4 md:px-7 py-4 md:py-6 flex flex-col gap-6">
      <div>
        <h1 className="text-white text-xl font-bold">Leads</h1>
        <p className="text-muted text-sm mt-1">Contact details submitted by visitors across all your bots.</p>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User size={14} className="text-accent" />
            <span className="text-white text-sm font-semibold">All Leads</span>
            {data && <span className="text-dim text-xs">({data.total})</span>}
            {leads.some(l => l.unread) && (
              <span className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full bg-accent/20 text-accent text-[10px] font-semibold">
                {leads.filter(l => l.unread).length} new
              </span>
            )}
          </div>
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="p-8 text-center text-muted text-sm">Loading…</div>
        ) : leads.length === 0 ? (
          <div className="p-10 text-center">
            <MessageSquare size={32} className="text-border mx-auto mb-3" />
            <p className="text-muted text-sm">No leads yet.</p>
            <p className="text-dim text-xs mt-1">When visitors submit the lead form on your chatbot, they'll appear here.</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left px-5 py-3 text-dim text-xs font-medium">Name</th>
                    <th className="text-left px-5 py-3 text-dim text-xs font-medium">Email</th>
                    <th className="text-left px-5 py-3 text-dim text-xs font-medium">Phone</th>
                    <th className="text-left px-5 py-3 text-dim text-xs font-medium">Bot</th>
                    <th className="text-left px-5 py-3 text-dim text-xs font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const name  = fieldValue(lead.fields, 'name', 'full name', 'fullname');
                    const email = fieldValue(lead.fields, 'email', 'email address');
                    const phone = fieldValue(lead.fields, 'phone', 'phone number', 'mobile');
                    return (
                      <tr
                        key={lead._id}
                        onClick={() => openLead(lead)}
                        className={`border-b border-border last:border-0 hover:bg-white/[0.02] transition-colors cursor-pointer border-l-2 ${
                          lead.unread ? 'border-l-accent bg-accent/[0.06]' : 'border-l-transparent'
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="relative w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                              {lead.unread && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent ring-2 ring-card" aria-label="Unread" />}
                              <User size={12} className="text-accent" />
                            </div>
                            <span className={`text-white ${lead.unread ? 'font-semibold' : 'font-medium'}`}>{name || <span className="text-dim">—</span>}</span>
                            {lead.unread && (
                              <span className="px-1.5 py-0.5 rounded-full bg-accent text-white text-[9px] font-semibold uppercase tracking-wide">New</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {email ? (
                            <a href={`mailto:${email}`} className="text-accent hover:underline flex items-center gap-1.5">
                              <Mail size={11} />
                              {email}
                            </a>
                          ) : <span className="text-dim">—</span>}
                        </td>
                        <td className="px-5 py-3.5">
                          {phone ? (
                            <span className="text-muted flex items-center gap-1.5">
                              <Phone size={11} />
                              {phone}
                            </span>
                          ) : <span className="text-dim">—</span>}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="flex items-center gap-1.5 text-muted">
                            <Bot size={11} />
                            {lead.botName}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-dim text-xs whitespace-nowrap">
                          {new Date(lead.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-border">
              {leads.map((lead) => {
                const name  = fieldValue(lead.fields, 'name', 'full name', 'fullname');
                const email = fieldValue(lead.fields, 'email', 'email address');
                const phone = fieldValue(lead.fields, 'phone', 'phone number', 'mobile');
                return (
                  <div
                    key={lead._id}
                    onClick={() => openLead(lead)}
                    className={`px-4 py-3.5 flex items-start gap-3 cursor-pointer border-l-2 ${lead.unread ? 'border-l-accent bg-accent/[0.06]' : 'border-l-transparent'}`}
                  >
                    <div className="relative w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0 mt-0.5">
                      {lead.unread && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent ring-2 ring-card" aria-label="Unread" />}
                      <User size={13} className="text-accent" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className={`text-white text-sm ${lead.unread ? 'font-semibold' : 'font-medium'}`}>
                        {name || 'Anonymous'}
                        {lead.unread && <span className="ml-2 px-1.5 py-0.5 rounded-full bg-accent text-white text-[9px] font-semibold uppercase tracking-wide align-middle">New</span>}
                      </p>
                      {email && <p className="text-accent text-xs">{email}</p>}
                      {phone && <p className="text-muted text-xs">{phone}</p>}
                      <p className="text-dim text-[11px]">{lead.botName} · {new Date(lead.createdAt).toLocaleDateString()}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {data && data.pages > 1 && (
              <div className="px-5 py-3.5 border-t border-border flex items-center justify-between">
                <span className="text-dim text-xs">Page {data.page} of {data.pages}</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="w-7 h-7 rounded-lg border border-border flex items-center justify-center text-muted hover:text-white disabled:opacity-30 transition-colors"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    onClick={() => setPage(p => Math.min(data.pages, p + 1))}
                    disabled={page === data.pages}
                    className="w-7 h-7 rounded-lg border border-border flex items-center justify-center text-muted hover:text-white disabled:opacity-30 transition-colors"
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
