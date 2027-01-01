import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { brand } from '@/config/brand';

export function BrandMark() {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      className="flex shrink-0 items-center gap-2 font-sans text-xl font-extrabold min-[22rem]:gap-2.5 min-[22rem]:text-2xl"
    >
      <img
        src="/favicon.svg"
        alt=""
        width={44}
        height={44}
        className="size-9 min-[22rem]:size-11"
      />
      {t(brand.nameKey)}
    </Link>
  );
}
