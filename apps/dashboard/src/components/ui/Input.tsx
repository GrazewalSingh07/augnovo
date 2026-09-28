import React, { useState } from 'react';
import type { LucideIcon } from 'lucide-react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: LucideIcon;
  label?: string;
  error?: string;
}

const DEFAULT_MAX: Record<string, number> = { email: 200, tel: 30, url: 500, password: 128, search: 100 };

export default function Input({ icon: Icon, label, error, type, className = '', maxLength, ...props }: InputProps) {
  const [showPass, setShowPass] = useState(false);
  // Every text-like input gets a ceiling unless the caller sets one
  const resolvedMax = maxLength ?? DEFAULT_MAX[type || 'text'] ?? 200;
  const isPassword = type === 'password';
  const resolvedType = isPassword ? (showPass ? 'text' : 'password') : type;

  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-xs font-medium text-muted">{label}</label>}
      <div className="relative flex items-center">
        {Icon && (
          <Icon size={14} className="absolute left-3.5 text-dim pointer-events-none z-10" />
        )}
        <input
          type={resolvedType}
          className={[
            'w-full bg-input-bg border border-input-border rounded-xl text-[13px] text-white',
            'placeholder:text-dim outline-none transition-colors duration-150',
            'focus:border-accent/60',
            'py-3',
            Icon ? 'pl-10 pr-4' : 'px-4',
            isPassword ? 'pr-10' : '',
            error ? 'border-red-500/50' : '',
            className,
          ].join(' ')}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPass(s => !s)}
            className="absolute right-3.5 text-dim hover:text-muted transition-colors"
          >
            {showPass ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
