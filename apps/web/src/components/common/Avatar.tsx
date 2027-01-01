import { cn } from '@/lib/utils';

const colours = [
  'bg-brand text-foreground',
  'bg-foreground text-background',
  'bg-[#ffd3b5] text-foreground',
];
const sizes = {
  sm: 'size-8 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-16 text-xl sm:size-20 sm:text-2xl',
};

/** Initials on a colour that always stays the same for one name. */
export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words.at(-1) : '']
    .map((word) => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toUpperCase();
  const sum = Array.from(name).reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0);
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-sans font-extrabold select-none',
        colours[sum % colours.length],
        sizes[size],
        className,
      )}
    >
      {letters}
    </span>
  );
}
