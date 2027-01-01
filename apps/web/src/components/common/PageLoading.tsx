import { useTranslation } from 'react-i18next';

export function PageLoading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="py-16 text-muted-foreground">
      {t('common.loading')}
    </p>
  );
}
