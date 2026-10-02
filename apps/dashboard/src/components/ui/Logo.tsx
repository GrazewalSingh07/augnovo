const LETTERS = [
  { char: 'A', y: 2,   rotate: -8 },
  { char: 'U', y: -2,  rotate: -4 },
  { char: 'G', y: -6,  rotate: 2 },
  { char: 'N', y: -10, rotate: 6 },
  { char: 'O', y: -6,  rotate: 4 },
  { char: 'V', y: -2,  rotate: -2 },
  { char: 'O', y: 2,   rotate: -6 },
];

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  /** Colour class for the letters. Defaults to white — every placement sits
   *  on a dark surface except the mobile auth bar, which is white. */
  className?: string;
}

const sizes = {
  sm: 'text-sm tracking-[0.15em]',
  md: 'text-lg tracking-[0.15em]',
  lg: 'text-2xl tracking-[0.12em]',
};

export default function Logo({ size = 'md', className = 'text-white' }: LogoProps) {
  return (
    <span className={`inline-flex font-bold uppercase ${sizes[size]}`}>
      {LETTERS.map((l, i) => (
        <span
          key={i}
          className={`inline-block ${className}`}
          style={{
            transform: `translateY(${l.y}px) rotate(${l.rotate}deg)`,
          }}
        >
          {l.char}
        </span>
      ))}
    </span>
  );
}
