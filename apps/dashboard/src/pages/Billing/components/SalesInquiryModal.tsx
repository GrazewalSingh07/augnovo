import { useState } from 'react';
import { X, CheckCircle } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useAuthStore } from '@/store/authStore';
import api from '@/services/client';

// Shared "Talk to Sales" form — used by the Enterprise plan card and the
// Custom Solution banner. Posts to /billing/sales-inquiry (emails sales +
// acknowledges the customer).
export default function SalesInquiryModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useAuthStore((s) => s.user);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    company: '',
    phone: '',
    message: '',
  });

  if (!open) return null;

  const handleSubmit = async () => {
    if (!form.name || !form.email) return;
    setError('');
    setLoading(true);
    try {
      await api.post('/billing/sales-inquiry', form);
      setSubmitted(true);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not send your inquiry — please try again.');
    }
    setLoading(false);
  };

  const close = () => {
    onClose();
    setSubmitted(false);
    setError('');
    setForm({ name: user?.name || '', email: user?.email || '', company: '', phone: '', message: '' });
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-[480px] max-h-[92vh] overflow-y-auto p-5 md:p-6">
        {submitted ? (
          <div className="text-center py-8">
            <CheckCircle size={48} className="text-green-400 mx-auto mb-4" />
            <h3 className="text-white text-lg font-semibold mb-2">Thanks for reaching out!</h3>
            <p className="text-muted text-sm mb-6">Our team will get back to you within 24 hours. We've also sent a confirmation to your email.</p>
            <Button onClick={close}>Done</Button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-white text-lg font-semibold">Talk to Sales</h3>
              <button onClick={close} className="text-muted hover:text-white"><X size={18} /></button>
            </div>
            <p className="text-muted text-sm mb-5">Tell us about your needs and we'll craft a custom Enterprise plan for your team.</p>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-muted text-xs block mb-1.5">Name *</label>
                  <input maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent" />
                </div>
                <div>
                  <label className="text-muted text-xs block mb-1.5">Email *</label>
                  <input maxLength={200} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-muted text-xs block mb-1.5">Company</label>
                  <input maxLength={200} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent" />
                </div>
                <div>
                  <label className="text-muted text-xs block mb-1.5">Phone</label>
                  <input maxLength={30} type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent" />
                </div>
              </div>
              <div>
                <label className="text-muted text-xs block mb-1.5">What are you looking for?</label>
                <textarea maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={3} placeholder="Tell us about your use case, expected volume, and any specific requirements..." className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent resize-none" />
              </div>
            </div>

            {error && <p className="text-red-400 text-sm mt-3">{error}</p>}

            <div className="flex justify-end gap-3 mt-5">
              <button onClick={close} className="px-4 py-2.5 text-sm text-muted hover:text-white">Cancel</button>
              <Button onClick={handleSubmit} loading={loading} disabled={!form.name || !form.email}>Submit Inquiry</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
