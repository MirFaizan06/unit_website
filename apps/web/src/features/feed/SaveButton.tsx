import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { cn } from '@/lib/utils';
import { useSaved } from './api';

export function SaveButton({ materialId, quiet = false }: { materialId: string; quiet?: boolean }) {
  const { t } = useTranslation();
  const signedIn = useAuth().status === 'signedIn';
  const { saved, change } = useSaved(materialId, signedIn);
  if (!signedIn || saved === undefined) return null;
  return (
    <div>
      <Button
        variant={quiet ? 'ghost' : 'outline'}
        size={quiet ? 'sm' : 'default'}
        aria-pressed={saved}
        disabled={change.isPending}
        onClick={() => change.mutate(!saved)}
      >
        <Bookmark aria-hidden className={cn(saved && 'pop fill-current text-primary')} />
        <span className={cn(quiet && 'max-sm:sr-only')}>
          {t(saved ? 'feed.saved' : 'feed.save')}
        </span>
      </Button>
      {change.isError ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {t('errors.generic')}
        </p>
      ) : null}
    </div>
  );
}
