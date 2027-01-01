import { ArrowRight, Landmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useHomeInstitutions } from '@/features/institutions/api';

/** The universities with material, as a way into it. Left out while there are none. */
export function UniversityList({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { data } = useHomeInstitutions();
  if (!data || data.universities.length === 0) return null;
  return (
    <section className={className}>
      <h2 className="title-section">{t('home.byUniversity')}</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.universities.map((item) => (
          <li key={item.slug}>
            <Link
              to={`/universities/${item.slug}`}
              className="surface lift flex h-full items-center gap-3.5 px-4 py-3 leading-snug font-extrabold"
            >
              <span aria-hidden className="tile">
                <Landmark className="size-5.5" />
              </span>
              <bdi className="min-w-0 flex-1">{item.name}</bdi>
              <ArrowRight aria-hidden className="size-4.5 shrink-0 rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
