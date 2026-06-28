import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import api from '@/services/client';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { BOT_TYPE_OPTIONS, type BotType } from '@/types/bot';

export default function BotCreate() {
  const [name, setName]           = useState('');
  const [description, setDesc]    = useState('');
  const [type, setType]           = useState<BotType>('general');
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);
  const navigate                  = useNavigate();
  const qc                        = useQueryClient();

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Bot name is required');
    setLoading(true);
    try {
      const { data } = await api.post('/bots', { name, description, type });
      qc.invalidateQueries({ queryKey: ['bots'] });
      navigate(`/bots/${data._id}/documents`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create bot');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8 max-w-xl">
      <button onClick={() => navigate('/')} className="flex items-center gap-2 text-muted hover:text-white text-sm mb-6 transition-colors">
        <ArrowLeft size={16} /> Back
      </button>
      <h1 className="text-white text-2xl font-semibold mb-1">Create a new bot</h1>
      <p className="text-muted text-sm mb-8">Give your bot a name, then upload documents.</p>

      <div className="bg-card border border-border rounded-xl p-6">
        {error && <p className="text-red-400 text-sm mb-4 bg-red-400/10 px-3 py-2 rounded-lg">{error}</p>}
        <form onSubmit={handle} className="flex flex-col gap-5">
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Bot Name *</label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Support Bot" required />
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Bot Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as BotType)}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors"
            >
              {BOT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <p className="text-dim text-xs mt-1">Determines how the bot responds — tone, style, and domain-specific behavior</p>
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Description</label>
            <textarea value={description} onChange={e => setDesc(e.target.value)} rows={3}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent/60 transition-colors resize-none placeholder:text-dim"
              placeholder="What does this bot help with?" />
          </div>
          <Button type="submit" loading={loading} size="lg" className="w-full">Create Bot →</Button>
        </form>
      </div>
    </div>
  );
}
