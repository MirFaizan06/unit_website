import { useTranslation } from 'react-i18next';
import { i18n } from '.';

/** Translates a key that comes from a validation schema, where its type is only `string`. */
export function useMessage() {
  const { t } = useTranslation();
  return (key: string | undefined) =>
    key && i18n.exists(key) ? (t as (key: string) => string)(key) : undefined;
}
