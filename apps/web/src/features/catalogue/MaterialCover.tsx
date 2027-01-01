import { FileText, NotebookPen, PencilRuler, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { MaterialCardData, MaterialType } from './api';
import { isPractice } from './TypeBadge';

/** Practice papers are dashed, so they never look like a real exam paper. */
export const typeLooks = {
  pyq: { icon: FileText, cover: 'bg-brand', dark: false },
  notes: { icon: NotebookPen, cover: 'bg-foreground text-background', dark: true },
  model_paper: {
    icon: PencilRuler,
    cover: 'bg-primary-soft border-2 border-dashed border-brand',
    dark: false,
  },
  mock_test: { icon: Timer, cover: 'bg-card border-2 border-dashed border-brand', dark: false },
} satisfies Record<MaterialType, object>;

/** The shelf of books from the design. Decoration only. */
function Books({ type }: { type: MaterialType }) {
  const { dark } = typeLooks[type];
  const ink = dark ? 'fill-brand' : 'fill-foreground';
  const white = type === 'pyq' || dark ? 'fill-white' : 'fill-brand';
  return (
    <svg
      aria-hidden
      viewBox="70 30 220 125"
      className="absolute end-5 bottom-0 -z-10 h-[45%] max-h-36 sm:h-3/5 rtl:-scale-x-100"
    >
      <rect x="90" y="45" width="40" height="100" rx="6" className={white} />
      <rect x="140" y="30" width="46" height="115" rx="6" className={ink} />
      <rect x="196" y="60" width="38" height="85" rx="6" fill="#ffd3b5" />
      <rect x="70" y="145" width="220" height="10" className={ink} />
    </svg>
  );
}

type Covered = Pick<
  MaterialCardData,
  'material_type' | 'subject_name' | 'semester' | 'exam_year' | 'exam_session'
> & { page_count?: number | null };

/** A drawn cover, so a list never downloads the document itself. */
export function MaterialCover({ material, className }: { material: Covered; className?: string }) {
  const { t } = useTranslation();
  const { icon: Icon, cover } = typeLooks[material.material_type];
  const when = [material.exam_session, material.exam_year].filter(Boolean).join(' ');
  return (
    <div
      className={cn(
        'relative isolate flex min-h-48 flex-col justify-between gap-5 overflow-hidden rounded-3xl p-5 sm:min-h-56 sm:p-6',
        cover,
        className,
      )}
    >
      <Books type={material.material_type} />
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
        <span className="flex items-center gap-1.5 rounded-full border bg-card px-3.5 py-1">
          <Icon aria-hidden className="size-4" />
          {t(`types.${material.material_type}`)}
        </span>
        {isPractice(material.material_type) ? (
          <span className="rounded-full bg-foreground px-3.5 py-1 text-background">
            {t('home.unofficial')}
          </span>
        ) : null}
      </p>
      <div className="max-w-1/2 sm:max-w-[60%]">
        <p className="line-clamp-3 text-2xl leading-tight font-extrabold tracking-tight break-words sm:text-3xl">
          <bdi>{material.subject_name}</bdi>
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-2 text-sm font-semibold">
          <span>{t('onboarding.semesterNumber', { number: material.semester })}</span>
          {when ? (
            <>
              <span aria-hidden>·</span>
              <bdi>{when}</bdi>
            </>
          ) : null}
          {material.page_count ? (
            <>
              <span aria-hidden>·</span>
              <span>{t('catalogue.pages', { number: material.page_count })}</span>
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}
