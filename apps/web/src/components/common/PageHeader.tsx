import type { ReactNode } from 'react';
import { Link } from 'react-router';

export type Crumb = { to?: string; label: ReactNode };
type PageHeaderProps = {
  /** Shown before the title, such as a person's picture. */
  lead?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  /** The way here. The last one is the page itself and has no address. */
  crumbs?: { label: string; items: Crumb[] };
  children?: ReactNode;
};

/** The plain, large title at the top of every page. */
export function PageHeader({ lead, title, text, action, crumbs, children }: PageHeaderProps) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center gap-4">
        {lead}
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="title-page break-words">{title}</h1>
          {text ? <div className="mt-2 max-w-prose text-muted-foreground">{text}</div> : null}
        </div>
        {action}
      </div>
      {crumbs ? (
        <nav aria-label={crumbs.label} className="mt-3 text-sm text-muted-foreground">
          <ol className="flex flex-wrap gap-x-2">
            {crumbs.items.map(({ to, label }, index) => (
              <li key={index} className="flex min-w-0 gap-2 py-0.5">
                {index > 0 ? (
                  <span aria-hidden className="py-0.5">
                    /
                  </span>
                ) : null}
                {to ? (
                  <Link
                    to={to}
                    className="inline-block min-w-6 py-0.5 underline underline-offset-2 hover:text-primary"
                  >
                    {label}
                  </Link>
                ) : (
                  <span aria-current="location" className="min-w-0 py-0.5 break-words">
                    {label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </header>
  );
}
