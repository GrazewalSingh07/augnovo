import React from 'react';

type Variant = 'green' | 'yellow' | 'red' | 'blue' | 'purple' | 'gray';

interface BadgeProps {
  variant?: Variant;
  children: React.ReactNode;
  dot?: boolean;
}

const variants: Record<Variant, string> = {
  green:  'bg-green-500/15  text-green-400',
  yellow: 'bg-yellow-500/15 text-yellow-400',
  red:    'bg-red-500/15    text-red-400',
  blue:   'bg-blue-500/15   text-blue-400',
  purple: 'bg-accent/15     text-accent-text',
  gray:   'bg-white/8       text-muted',
};

export default function Badge({ variant = 'gray', children, dot }: BadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${variants[variant]}`}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${variant === 'green' ? 'bg-green-400' : variant === 'yellow' ? 'bg-yellow-400' : 'bg-current'}`} />}
      {children}
    </span>
  );
}
