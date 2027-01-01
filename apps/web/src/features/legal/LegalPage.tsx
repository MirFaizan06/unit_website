import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '@/components/common/PageHeader';
import { contactEmail, grievanceOfficer, legalSince } from '@/config/legal';
import { useFormat } from '@/features/files/format';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLocale } from '@/i18n';
import { legalPages, type LegalPageName } from './LegalLinks';
import { legalTexts } from './texts';

const heading = 'title-section';

export function LegalPage({ page }: { page: LegalPageName }) {
  const { t } = useTranslation();
  const [locale] = useLocale();
  const format = useFormat();
  const title = t(`legal.${page}`);
  usePageTitle(title);
  const { intro, sections } = legalTexts[locale][page];
  const parts = [...sections.map((section) => section.title), t('legal.contact')];
  return (
    <>
      <PageHeader title={title} text={t('legal.since', { date: format.date(legalSince) })} />
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
        <nav
          aria-label={t('legal.onThisPage')}
          className="surface hidden p-5 lg:sticky lg:top-24 lg:block lg:self-start"
        >
          <p className="font-bold">{t('legal.onThisPage')}</p>
          <ol className="mt-2 text-sm">
            {parts.map((part, index) => (
              <li key={part}>
                <a
                  href={`#part-${index + 1}`}
                  className="flex min-h-9 items-center text-muted-foreground underline-offset-4 hover:underline hover:text-primary"
                >
                  {part}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="min-w-0">
          <p className="max-w-prose text-lg">{intro}</p>
          {sections.map(({ title: name, points }, index) => (
            <section key={name} id={`part-${index + 1}`} className="mt-9 scroll-mt-24">
              <h2 className={heading}>{name}</h2>
              <ul className="mt-3 max-w-prose list-disc space-y-2 ps-5 marker:text-brand">
                {points.map((point) => (
                  <li key={point} className="break-words">
                    {point}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section id={`part-${parts.length}`} className="mt-9 scroll-mt-24">
            <h2 className={heading}>{t('legal.contact')}</h2>
            <p className="mt-3 max-w-prose">
              {contactEmail ? (
                <>
                  {t('legal.contactText')}{' '}
                  <a
                    href={`mailto:${contactEmail}`}
                    className="font-semibold break-all text-primary underline"
                    dir="ltr"
                  >
                    {contactEmail}
                  </a>
                </>
              ) : (
                t('legal.contactMissing')
              )}
            </p>
            {grievanceOfficer ? (
              <p className="mt-2">{t('legal.officer', { name: grievanceOfficer })}</p>
            ) : null}
          </section>
          <p className="mt-9 flex flex-wrap gap-x-6 gap-y-2 border-t pt-5 text-sm">
            {legalPages
              .filter((other) => other !== page)
              .map((other) => (
                <Link
                  key={other}
                  to={`/${other}`}
                  className="flex min-h-9 items-center font-semibold underline underline-offset-4 hover:text-primary"
                >
                  {t(`legal.${other}`)}
                </Link>
              ))}
          </p>
        </article>
      </div>
    </>
  );
}
