import { useTranslation } from 'react-i18next';

/** The ten semesters as dropdown choices. */
export function useSemesters() {
  const { t } = useTranslation();
  const options = Array.from({ length: 10 }, (_, index) => ({
    id: String(index + 1),
    name: t('onboarding.semesterNumber', { number: index + 1 }),
  }));
  return [{ options }];
}
