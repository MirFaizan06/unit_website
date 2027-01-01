import { Link, useSearchParams } from 'react-router';
import { cn } from '@/lib/utils';

/** A tab, here and on the admin pages. The open one is underlined like the main menu. */
export const tabClass =
  'flex min-h-12 min-w-8 shrink-0 items-center justify-center border-b-3 font-semibold whitespace-nowrap hover:text-foreground focus-visible:-outline-offset-3';

type ViewTabsProps<V extends string> = {
  label: string;
  views: readonly { value: V; label: string }[];
  current: V;
  /** Other parts of the address that should stay when the view changes. */
  keep?: readonly string[];
};

/** Views of one page. They live in the address, so reloading and going back keep them. */
export function ViewTabs<V extends string>({ label, views, current, keep }: ViewTabsProps<V>) {
  const [params] = useSearchParams();
  const address = (view: V, first: boolean) => {
    const next = new URLSearchParams(first ? {} : { view });
    for (const name of keep ?? []) {
      const value = params.get(name);
      if (value) next.set(name, value);
    }
    return `?${next}`;
  };
  return (
    <nav
      aria-label={label}
      className="mb-6 flex max-w-full gap-6 overflow-x-auto border-b [scrollbar-width:none]"
    >
      {views.map((view, index) => (
        <Link
          key={view.value}
          preventScrollReset
          to={address(view.value, index === 0)}
          aria-current={view.value === current ? 'true' : undefined}
          className={cn(
            tabClass,
            view.value === current ? 'border-brand' : 'border-transparent text-muted-foreground',
          )}
        >
          {view.label}
        </Link>
      ))}
    </nav>
  );
}
