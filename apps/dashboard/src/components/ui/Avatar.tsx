const COLORS = [
  'bg-accent',
  'bg-emerald-600',
  'bg-orange-600',
  'bg-pink-600',
  'bg-cyan-600',
  'bg-yellow-600',
  'bg-indigo-600',
  'bg-rose-600',
];

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export default function Avatar({ name, size = 'md', className = '' }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const colorIndex = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % COLORS.length;

  const sizes = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
  };

  return (
    <div
      className={`${sizes[size]} ${COLORS[colorIndex]} rounded-lg flex items-center justify-center font-semibold text-white shrink-0 ${className}`}
    >
      {initials}
    </div>
  );
}
