import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { brand } from '@/config/brand';

export function usePageTitle(title: string | undefined) {
  const { t } = useTranslation();
  const name = t(brand.nameKey);
  useEffect(() => {
    document.title = title ? `${title} | ${name}` : name;
    return () => {
      document.title = name;
    };
  }, [title, name]);
}
