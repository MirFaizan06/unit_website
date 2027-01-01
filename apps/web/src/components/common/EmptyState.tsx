import { CloudOff, Telescope, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  text: string;
  action?: ReactNode;
  icon?: LucideIcon;
  /** Something went wrong, as opposed to there being nothing yet. */
  failed?: boolean;
  /** It is the whole page, so its title is the page's main heading. */
  page?: boolean;
};

export function EmptyState({
  title,
  text,
  action,
  failed = false,
  page = false,
  icon: Icon = failed ? CloudOff : Telescope,
}: EmptyStateProps) {
  const Heading = page ? 'h1' : 'h2';
  return (
    <section className="dashed p-6">
      <span aria-hidden className="tile mb-4">
        <Icon className="size-6" />
      </span>
      <Heading className={page ? 'title-page' : 'title-section'}>{title}</Heading>
      <p className="mt-2 max-w-prose text-muted-foreground">{text}</p>
      {action ? <div className="mt-6 flex flex-wrap gap-2">{action}</div> : null}
    </section>
  );
}
