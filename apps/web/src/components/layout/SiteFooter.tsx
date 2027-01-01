import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { Button } from '@/components/ui/button';
import { brand } from '@/config/brand';

const groups = [
  {
    title: 'footer.explore',
    links: [
      { to: '/explore', label: 'nav.explore' },
      { to: '/requests', label: 'nav.requests' },
      { to: '/contributors', label: 'nav.contributors' },
    ],
  },
  {
    title: 'footer.study',
    links: [
      { to: '/feed', label: 'nav.feed' },
      { to: '/saved', label: 'nav.saved' },
      { to: '/following', label: 'nav.following' },
    ],
  },
  {
    title: 'footer.share',
    links: [
      { to: '/upload', label: 'contributors.join' },
      { to: '/institutions', label: 'institutions.join' },
      { to: '/guidelines', label: 'legal.guidelines' },
      { to: '/profile', label: 'nav.profile' },
    ],
  },
] as const;

export function SiteFooter() {
  const { t } = useTranslation();
  return (
    <footer className="bg-primary-soft pt-8 pb-6">
      <div className="wrap">
        <div className="mb-6 grid items-center gap-4 md:grid-cols-[1fr_auto]">
          <div>
            <p className="font-sans text-3xl leading-none font-extrabold">{t(brand.nameKey)}</p>
            <p className="mt-1.5 text-muted-foreground">{t('footer.about')}</p>
          </div>
          <Button asChild size="lg">
            <Link to="/requests">{t('requests.new')}</Link>
          </Button>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {groups.map(({ title, links }) => (
            <nav key={title} aria-label={t(title)} className="rounded-2xl bg-card px-5 pt-4 pb-2">
              <h2 className="mb-1 font-sans text-sm font-extrabold text-primary">{t(title)}</h2>
              <ul className="divide-y">
                {links.map(({ to, label }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      className="flex min-h-12 items-center justify-between gap-3 font-semibold hover:text-primary"
                    >
                      {t(label)}
                      <ArrowRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                      />
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-5 text-sm text-muted-foreground">
          <p>
            © {new Date().getFullYear()} {t(brand.nameKey)}
          </p>
          <nav aria-label={t('legal.links')} className="flex gap-5">
            {(['privacy', 'terms'] as const).map((page) => (
              <Link
                key={page}
                to={`/${page}`}
                className="flex min-h-11 items-center hover:text-primary hover:underline"
              >
                {t(`legal.${page}`)}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
