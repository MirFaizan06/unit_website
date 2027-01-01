import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

type LoadMoreProps = {
  shown: number;
  query: Pick<
    UseInfiniteQueryResult,
    'hasNextPage' | 'isFetchingNextPage' | 'isFetchNextPageError' | 'fetchNextPage'
  >;
};

/** A button instead of endless scrolling, so the end of the page stays reachable. */
export function LoadMore({ shown, query }: LoadMoreProps) {
  const { t } = useTranslation();
  return (
    <div className="mt-6">
      <p role="status" className="mb-3 text-sm text-muted-foreground">
        {t(query.hasNextPage ? 'catalogue.shownMore' : 'catalogue.shownAll', { number: shown })}
      </p>
      {query.isFetchNextPageError ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t('errors.generic')}
        </p>
      ) : null}
      {query.hasNextPage ? (
        <Button
          variant="outline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t(query.isFetchingNextPage ? 'common.loading' : 'catalogue.showMore')}
        </Button>
      ) : null}
    </div>
  );
}
