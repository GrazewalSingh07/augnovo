import { useState, useMemo } from 'react';
import { Lock, Eye, EyeOff, Check, X } from 'lucide-react';

// Password rules — keep the list short so the UI stays scannable at a glance.
// Order matters: what shows up as green first is what the user is likeliest
// to already have (length + lowercase), building confidence.
export const RULES = [
  { key: 'length', label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { key: 'lower',  label: 'A lowercase letter',    test: (p: string) => /[a-z]/.test(p) },
  { key: 'upper',  label: 'An uppercase letter',   test: (p: string) => /[A-Z]/.test(p) },
  { key: 'number', label: 'A number',              test: (p: string) => /\d/.test(p) },
  { key: 'symbol', label: 'A symbol',              test: (p: string) => /[^\w\s]/.test(p) },
] as const;

export type PasswordStrength = { score: number; label: string; color: string };

export function evaluatePassword(password: string): PasswordStrength {
  const passed = RULES.filter((r) => r.test(password)).length;
  const score = Math.min(passed, RULES.length);
  const labels = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'];
  const colors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-lime-500', 'bg-green-500', 'bg-green-600'];
  return { score, label: labels[score] || 'Very weak', color: colors[score] || 'bg-red-500' };
}

export function passwordIsAcceptable(password: string): boolean {
  return RULES.filter((r) => r.test(password)).length >= 4;
}

interface PasswordFieldProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showRules?: boolean;      // show the checklist under the field; default true for creation flows
  autoComplete?: 'new-password' | 'current-password';
  required?: boolean;
}

/**
 * A password input with a strength meter and a live checklist of criteria.
 * Used for both the create-account and reset-password flows so rules stay
 * consistent — enforce once, teach the user once.
 */
export default function PasswordField({
  label = 'Password',
  placeholder = 'Create a strong password',
  value,
  onChange,
  showRules = true,
  autoComplete = 'new-password',
  required,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const strength = useMemo(() => evaluatePassword(value), [value]);
  const showMeter = value.length > 0;
  // Only surface the rules checklist once the user is engaging with the field.
  // Keeps the initial form short — the rules jump in the moment they matter.
  const showRulesNow = showRules && (focused || value.length > 0);

  return (
    <div>
      <label className="block text-sm text-gray-700 mb-1.5">{label}</label>
      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
          <Lock size={16} className="text-gray-400" />
        </div>
        <input maxLength={500}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoComplete={autoComplete}
          required={required}
          className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-11 py-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:border-accent focus:bg-white transition-colors"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {showMeter && (
        <div className="mt-2">
          <div className="flex gap-1 h-1">
            {Array.from({ length: RULES.length }).map((_, i) => (
              <div
                key={i}
                className={`flex-1 rounded-full transition-colors ${i < strength.score ? strength.color : 'bg-gray-200'}`}
              />
            ))}
          </div>
          <p className="text-[11px] mt-1 text-gray-500">
            Strength: <span className="text-gray-700 font-medium">{strength.label}</span>
          </p>
        </div>
      )}

      {showRulesNow && (
        <ul className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1">
          {RULES.map((rule) => {
            const ok = rule.test(value);
            return (
              <li key={rule.key} className={`flex items-center gap-1.5 text-[11px] ${ok ? 'text-green-600' : 'text-gray-400'}`}>
                {ok ? <Check size={11} /> : <X size={11} />}
                {rule.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface ConfirmPasswordFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  original: string;
  autoComplete?: 'new-password' | 'current-password';
}

/** Second password input — validates against `original`; shows match state inline. */
export function ConfirmPasswordField({ value, onChange, original, autoComplete = 'new-password' }: ConfirmPasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const showState = value.length > 0;
  const matches = value === original;

  return (
    <div>
      <label className="block text-sm text-gray-700 mb-1.5">Confirm password</label>
      <div className="relative">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
          <Lock size={16} className="text-gray-400" />
        </div>
        <input maxLength={500}
          type={visible ? 'text' : 'password'}
          placeholder="Re-enter your password"
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required
          className={`w-full bg-gray-50 border rounded-xl pl-10 pr-11 py-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white transition-colors ${
            showState && !matches ? 'border-red-300 focus:border-red-500' : 'border-gray-200 focus:border-accent'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {showState && (
        <p className={`text-[11px] mt-1 flex items-center gap-1 ${matches ? 'text-green-600' : 'text-red-500'}`}>
          {matches ? <Check size={11} /> : <X size={11} />}
          {matches ? 'Passwords match' : "Passwords don't match yet"}
        </p>
      )}
    </div>
  );
}
