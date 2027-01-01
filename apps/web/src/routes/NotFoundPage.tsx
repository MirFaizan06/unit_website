import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';

export function NotFoundPage() {
  const { t } = useTranslation();
  usePageTitle(t('pages.notFound.title'));
  return (
    <>
      <PageHeader title={t('pages.notFound.title')} text={t('pages.notFound.text')} />
      <p
        aria-hidden
        className="mb-5 grid h-45 max-w-90 place-items-center rounded-3xl bg-brand font-sans text-8xl font-extrabold"
      >
        404
      </p>
      <Button asChild size="lg" className="w-full max-w-90">
        <Link to="/">{t('pages.notFound.action')}</Link>
      </Button>
    </>
  );
}
