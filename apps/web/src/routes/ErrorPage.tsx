import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export function ErrorPage() {
  const { t } = useTranslation();
  return (
    <main role="alert" className="wrap py-16">
      <h1 className="title-page">{t('pages.error.title')}</h1>
      <p className="mt-3 text-muted-foreground">{t('pages.error.text')}</p>
      <Button className="mt-6" onClick={() => window.location.reload()}>
        {t('pages.error.action')}
      </Button>
    </main>
  );
}
