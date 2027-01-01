import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A filter that is on or off. */
export function Chip({
  pressed,
  className,
  ...props
}: ComponentProps<'button'> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        'inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm sm:gap-2 sm:px-4.5 font-semibold whitespace-nowrap transition-colors duration-150 [&_svg]:size-4',
        pressed
          ? 'border-foreground bg-foreground text-background'
          : 'bg-card text-foreground hover:border-foreground',
        className,
      )}
      {...props}
    />
  );
}

/** Filters side by side. They wrap, so on a phone every one of them can be seen. */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}
