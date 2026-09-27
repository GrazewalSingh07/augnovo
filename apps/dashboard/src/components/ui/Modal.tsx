import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const sizes = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' };

export default function Modal({ open, onClose, title, subtitle, children, size = 'md' }: ModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel — capped at the viewport height so long content scrolls
          inside the modal instead of pushing the header off-screen. */}
      <div className={`relative w-full ${sizes[size]} max-h-[92vh] flex flex-col bg-card border border-border rounded-2xl shadow-2xl`}>
        {/* Header (sticky) */}
        <div className="flex items-start justify-between px-5 md:px-6 pt-5 md:pt-6 pb-4 border-b border-border shrink-0">
          <div className="min-w-0">
            <h2 className="text-white font-semibold text-lg truncate">{title}</h2>
            {subtitle && <p className="text-muted text-sm mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose} aria-label="Close"
            className="text-muted hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5 -mt-1 shrink-0 ml-2"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body (scrolls internally) */}
        <div className="px-5 md:px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
