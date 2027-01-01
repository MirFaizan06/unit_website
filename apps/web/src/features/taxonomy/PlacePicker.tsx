import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { Field } from '@/components/forms/Field';
import { Combobox } from '@/components/ui/combobox';
import { useColleges, useUniversities } from './api';
import type { Place } from './place';

type PlacePickerProps = {
  value: Place;
  onChange: (place: Place) => void;
  errors?: { university?: string | undefined; college?: string | undefined };
  /** Published material needs a listed college, so its form turns typing off. */
  allowTyped?: boolean;
  campusLabel?: string;
};

/** University first, then its colleges, then every other college, then typing a name. */
export function PlacePicker({
  value,
  onChange,
  errors = {},
  allowTyped = true,
  campusLabel,
}: PlacePickerProps) {
  const { t } = useTranslation();
  const universities = useUniversities();
  const colleges = useColleges(value.universityId);
  const list = colleges.data ?? [];
  const linked = list.filter((college) => college.link === 'linked');
  const legacy = list.filter((college) => college.link === 'legacy');
  const other = list.filter((college) => college.link === 'other');
  const { college } = value;

  if (universities.isError || colleges.isError) {
    return <Notice tone="error">{t('errors.listFailed')}</Notice>;
  }
  return (
    <div className="space-y-5">
      <Field label={t('place.university')} error={errors.university}>
        {(props) => (
          <Combobox
            {...props}
            groups={[{ options: universities.data ?? [] }]}
            value={value.universityId}
            placeholder={universities.isPending ? t('common.loading') : t('place.chooseUniversity')}
            searchPlaceholder={t('place.searchUniversity')}
            onSelect={(universityId) => onChange({ universityId, college: null })}
          />
        )}
      </Field>
      <Field
        label={t('place.college')}
        hint={
          !value.universityId
            ? t('place.universityFirst')
            : allowTyped
              ? t('place.collegeHint')
              : undefined
        }
        error={errors.college}
      >
        {(props) => (
          <Combobox
            {...props}
            disabled={!value.universityId || college?.kind === 'campus'}
            groups={[
              { heading: t('place.linked'), options: linked },
              { heading: t('place.legacy'), options: legacy },
              {
                heading: t(linked.length + legacy.length > 0 ? 'place.other' : 'place.all'),
                options: other,
              },
            ]}
            value={college?.kind === 'listed' ? college.id : null}
            valueLabel={college?.kind === 'typed' ? college.name : null}
            placeholder={
              value.universityId && colleges.isPending
                ? t('common.loading')
                : t(allowTyped ? 'place.chooseCollege' : 'files.chooseCollege')
            }
            searchPlaceholder={t(allowTyped ? 'place.searchCollege' : 'catalogue.searchCollege')}
            onSelect={(id) => onChange({ ...value, college: { kind: 'listed', id } })}
            {...(allowTyped && {
              onUseTyped: (name: string) =>
                onChange({ ...value, college: { kind: 'typed', name } }),
              typedLabel: (name: string) => t('place.useTyped', { name }),
            })}
          />
        )}
      </Field>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          disabled={!value.universityId}
          checked={college?.kind === 'campus'}
          onChange={(event) =>
            onChange({ ...value, college: event.target.checked ? { kind: 'campus' } : null })
          }
        />
        {campusLabel ?? t('place.campus')}
      </label>
    </div>
  );
}
