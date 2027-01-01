import { ArrowRight, BadgeCheck, Landmark, School } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/features/files/format';
import { cn } from '@/lib/utils';
import { useHomeInstitutions, type Listed } from './api';

const FIRST = 5;

/** A few names at first. The rest open in a box that scrolls, so the page never gets long. */
function Names({
  kind,
  title,
  icon: Icon,
  items,
}: {
  kind: 'universities' | 'colleges';
  title: string;
  icon: typeof School;
  items: Listed;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const heading = useId();
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="min-w-0">
      <h3 id={heading} className="flex items-center gap-2 font-sans text-lg font-extrabold">
        <Icon aria-hidden className="size-5 shrink-0 text-primary" />
        {title}
        <span className="font-semibold text-muted-foreground">{format.number(items.length)}</span>
      </h3>
      <ul
        aria-labelledby={heading}
        // A box that scrolls must be reachable with the keyboard.
        tabIndex={open ? 0 : undefined}
        className={cn('mt-2 divide-y', open && 'max-h-80 overflow-y-auto overscroll-contain pe-2')}
      >
        {(open ? items : items.slice(0, FIRST)).map((item) => (
          <li key={item.slug} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0 leading-snug break-words">
              <Link
                to={`/${kind}/${item.slug}`}
                className="inline-block py-1 underline-offset-4 hover:underline"
              >
                <bdi>{item.name}</bdi>
              </Link>
            </span>
            {item.member ? (
              <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">
                <BadgeCheck aria-hidden className="size-5" />
                {t('institutions.member')}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {items.length > FIRST ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          aria-expanded={open}
          aria-describedby={heading}
          onClick={() => setOpen(!open)}
        >
          {open
            ? t('institutions.showLess')
            : t('institutions.showAll', { number: format.number(items.length) })}
        </Button>
      ) : null}
    </div>
  );
}

/** Which institutions we have material for, and a way in for the next one. Left out if it did not load. */
export function HomeInstitutions() {
  const { t } = useTranslation();
  const { data } = useHomeInstitutions();
  if (!data) return null;
  const listed = data.shown && data.universities.length + data.colleges.length > 0;
  return (
    <section
      className={cn('wrap grid grid-cols-1 gap-8 pt-10', listed && 'lg:grid-cols-[1.9fr_1fr]')}
    >
      {listed ? (
        <div className="min-w-0">
          <h2 className="title-section">{t('institutions.listTitle')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            {t('institutions.listText')}
          </p>
          <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            <Names
              kind="universities"
              title={t('institutions.universities')}
              icon={Landmark}
              items={data.universities}
            />
            <Names
              kind="colleges"
              title={t('institutions.colleges')}
              icon={School}
              items={data.colleges}
            />
          </div>
        </div>
      ) : null}
      <div className="flex flex-col items-start rounded-3xl bg-foreground p-5 text-background lg:self-start">
        <h2 className="text-2xl font-extrabold">{t('institutions.ctaTitle')}</h2>
        <p className="mt-2 max-w-prose">{t('institutions.ctaText')}</p>
        <Button asChild className="mt-6 h-auto min-h-12 max-w-full py-2 whitespace-normal">
          <Link to="/institutions">
            {t('institutions.join')}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
