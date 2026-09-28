import React, { useState } from 'react';

interface LightInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon: React.ElementType;
  label?: string;
}

const DEFAULT_MAX: Record<string, number> = { email: 200, tel: 30, url: 500, password: 128 };

export default function LightInput({ icon: Icon, label, maxLength, ...props }: LightInputProps) {
  const [showPass, setShowPass] = useState(false);
  const resolvedMax = maxLength ?? DEFAULT_MAX[props.type || 'text'] ?? 200;
  const isPassword = props.type === 'password';
  const resolvedType = isPassword ? (showPass ? 'text' : 'password') : props.type;
  const hasValue = typeof props.value === 'string' && props.value.length > 0;

  return (
    <div className="flex flex-col gap-2">
      {label && <label className="text-[14px] font-normal text-gray-900">{label}</label>}
      <div className="relative flex items-center">
        <Icon size={16} className="absolute left-4 text-gray-400 pointer-events-none z-10" />
        <input
          {...props}
          type={resolvedType}
          className={`w-full rounded-full text-sm outline-none transition-all py-3.5 pl-11 ${isPassword ? 'pr-11' : 'pr-4'} ${
            hasValue
              ? 'bg-[#151835] border border-[#252952] text-white placeholder:text-gray-400'
              : 'bg-white border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-accent'
          }`}
        />
        {isPassword && (
          <button type="button" tabIndex={-1} onClick={() => setShowPass(s => !s)}
            className={`absolute right-4 transition-colors ${hasValue ? 'text-gray-400 hover:text-gray-300' : 'text-gray-400 hover:text-gray-600'}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {showPass ? (
                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
              ) : (
                <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>
              )}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
