interface ProgressBarProps {
  value: number;
  max: number;
  className?: string;
}

export default function ProgressBar({ value, max, className = '' }: ProgressBarProps) {
  const percent = max > 0 ? Math.min((value / max) * 100, 100) : 0;

  return (
    <div className={`h-1.5 w-full rounded-full bg-white/10 overflow-hidden ${className}`}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] transition-all duration-300"
        style={{ width: percent > 0 ? `max(4px, ${percent}%)` : '0' }}
      />
    </div>
  );
}
