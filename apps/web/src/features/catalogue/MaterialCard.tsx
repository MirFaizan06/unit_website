import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useFormat } from '@/features/files/format';
import type { MaterialCardData } from './api';
import { typeLooks } from './MaterialCover';
import { isPractice } from './TypeBadge';

export const cardGrid = 'grid gap-3 md:grid-cols-2';

export function MaterialCard({ material }: { material: MaterialCardData }) {
  const { t } = useTranslation();
  const format = useFormat();
  const Icon = typeLooks[material.material_type].icon;
  const when = [material.exam_session, material.exam_year].filter(Boolean).join(' ');
  return (
    <article className="surface lift relative flex h-full items-start gap-3.5 p-4">
      <span aria-hidden className="tile">
        <Icon className="size-5.5" />
      </span>
      <div className="min-w-0 flex-1 text-sm text-muted-foreground">
        <h3 className="font-sans text-base leading-snug font-extrabold text-foreground">
          {/* The link covers the card, so the whole card can be tapped. */}
          <Link
            to={`/materials/${material.slug}`}
            className="line-clamp-2 break-words after:absolute after:inset-0"
          >
            <bdi>{material.title}</bdi>
          </Link>
        </h3>
        <p className="mt-0.5">
          {t(`types.${material.material_type}`)}
          {' · '}
          <bdi>{material.subject_name}</bdi>
          {' · '}
          {t('onboarding.semesterNumber', { number: material.semester })}
          {when ? (
            <>
              {' · '}
              <bdi>{when}</bdi>
            </>
          ) : null}
        </p>
        <p className="truncate">
          <bdi>{material.college_name ?? material.university_name}</bdi>
        </p>
        <p className="truncate">
          <bdi>{material.uploader_display}</bdi>
          {' · '}
          {t('feed.downloads', { number: format.number(material.download_count) })}
        </p>
        {isPractice(material.material_type) ? (
          <p className="mt-2 w-fit rounded-full bg-primary-soft px-3 py-1 font-semibold text-foreground">
            {t('home.unofficial')}
          </p>
        ) : null}
      </div>
      <ArrowRight aria-hidden className="mt-3.5 size-4.5 shrink-0 rtl:rotate-180" />
    </article>
  );
}
