import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { Field } from '@/components/forms/Field';
import { Combobox } from '@/components/ui/combobox';
import { useColleges, useSubjects, useUniversities, type Named } from '@/features/taxonomy/api';
import { useStocked } from '@/features/institutions/api';
import { Select } from '@/components/ui/select';
import { useSemesters } from '@/features/taxonomy/useSemesters';
import { materialTypes } from './api';
import { readFilters, writeFilters, type Filters } from './filters';

const FIRST_LISTED_YEAR = 2010;
const bySlug = (items: Named[] = []) => items.map(({ slug, name }) => ({ id: slug, name }));

type FilterFieldsProps = { filters: Filters; onChange: (changes: Partial<Filters>) => void };

export function FilterFields({ filters, onChange }: FilterFieldsProps) {
  const { t } = useTranslation();
  const semesters = useSemesters();
  const universities = useUniversities();
  const subjects = useSubjects();
  const stocked = useStocked();
  const university = universities.data?.find((item) => item.slug === filters.university);
  // Waits for the university's id, so the list does not load twice.
  const colleges = useColleges(
    university?.id ?? null,
    filters.university === null || universities.data !== undefined,
  );
  const offered = stocked('colleges', colleges.data, filters.college);
  const linked = offered.filter((college) => college.link !== 'other');
  const other = offered.filter((college) => college.link === 'other');
  const thisYear = new Date().getFullYear();
  const years = Array.from(
    { length: thisYear - FIRST_LISTED_YEAR + 1 },
    (_, index) => thisYear - index,
  );
  if (filters.year && !years.includes(filters.year)) years.push(filters.year);

  if (universities.isError || subjects.isError || colleges.isError) {
    return <Notice tone="error">{t('errors.listFailed')}</Notice>;
  }
  /** Plain selects go through the same reader as the address, so values stay valid. */
  const pick = (name: 'semester' | 'type' | 'year', value: string) => {
    const params = writeFilters(filters);
    params.set(name, value);
    onChange({ [name]: readFilters(params)[name] });
  };
  return (
    <div className="space-y-4">
      <Field label={t('place.university')}>
        {(props) => (
          <Combobox
            {...props}
            groups={[
              { options: bySlug(stocked('universities', universities.data, filters.university)) },
            ]}
            value={filters.university}
            placeholder={t('catalogue.any')}
            searchPlaceholder={t('place.searchUniversity')}
            clearLabel={t('catalogue.any')}
            onSelect={(id) => onChange({ university: id, college: null })}
            onClear={() => onChange({ university: null, college: null })}
          />
        )}
      </Field>
      <Field label={t('place.college')}>
        {(props) => (
          <Combobox
            {...props}
            groups={[
              { heading: t('place.linked'), options: bySlug(linked) },
              {
                heading: t(linked.length > 0 ? 'place.other' : 'place.all'),
                options: bySlug(other),
              },
            ]}
            value={filters.college}
            placeholder={t('catalogue.any')}
            searchPlaceholder={t('catalogue.searchCollege')}
            clearLabel={t('catalogue.any')}
            onSelect={(id) => onChange({ college: id })}
            onClear={() => onChange({ college: null })}
          />
        )}
      </Field>
      <Field label={t('catalogue.subject')}>
        {(props) => (
          <Combobox
            {...props}
            groups={[{ options: bySlug(subjects.data) }]}
            value={filters.subject}
            placeholder={t('catalogue.any')}
            searchPlaceholder={t('onboarding.searchSubject')}
            clearLabel={t('catalogue.any')}
            onSelect={(id) => onChange({ subject: id })}
            onClear={() => onChange({ subject: null })}
          />
        )}
      </Field>
      <Field label={t('onboarding.semester')}>
        {(props) => (
          <Select
            {...props}
            groups={semesters}
            value={String(filters.semester ?? '')}
            onSelect={(id) => pick('semester', id)}
            placeholder={t('catalogue.any')}
            clearLabel={t('catalogue.any')}
          />
        )}
      </Field>
      <Field label={t('catalogue.type')}>
        {(props) => (
          <Select
            {...props}
            groups={[
              { options: materialTypes.map((item) => ({ id: item, name: t(`types.${item}`) })) },
            ]}
            value={filters.type ?? ''}
            onSelect={(id) => pick('type', id)}
            placeholder={t('catalogue.any')}
            clearLabel={t('catalogue.any')}
          />
        )}
      </Field>
      <Field label={t('catalogue.year')}>
        {(props) => (
          <Select
            {...props}
            groups={[{ options: years.map((year) => ({ id: String(year), name: String(year) })) }]}
            value={String(filters.year ?? '')}
            onSelect={(id) => pick('year', id)}
            placeholder={t('catalogue.any')}
            clearLabel={t('catalogue.any')}
          />
        )}
      </Field>
    </div>
  );
}
