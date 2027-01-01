import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageLoading } from '@/components/common/PageLoading';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/features/files/format';
import { cn } from '@/lib/utils';
import { useAdminAction, useCommunity, type AdminBadge, type Announcement } from './api';
import { AdminHeading, Failure, ReasonAction, Tag } from './shared';

function Announce() {
  const { t } = useTranslation();
  const { pending, failure, run } = useAdminAction();
  const [english, setEnglish] = useState('');
  const [urdu, setUrdu] = useState('');
  const [asking, setAsking] = useState(false);
  const fields = [
    { label: t('community.english'), hint: undefined, dir: 'ltr', value: english, set: setEnglish },
    {
      label: t('community.urdu'),
      hint: t('community.urduHint'),
      dir: 'rtl',
      value: urdu,
      set: setUrdu,
    },
  ];
  return (
    <form
      className="space-y-4 surface p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!asking) {
          setAsking(true);
          return;
        }
        void run('admin_announce', { p_text_en: english, p_text_ur: urdu || null }).then((done) => {
          setAsking(false);
          if (!done) return;
          setEnglish('');
          setUrdu('');
        });
      }}
    >
      {fields.map(({ label, hint, dir, value, set }) => (
        <Field key={label} label={label} hint={hint}>
          {(props) => (
            <textarea
              {...props}
              dir={dir}
              rows={2}
              maxLength={500}
              value={value}
              onChange={(event) => {
                set(event.target.value);
                setAsking(false);
              }}
              className={cn(controlClass, 'h-auto py-2.5')}
            />
          )}
        </Field>
      ))}
      {asking ? <p className="font-medium">{t('community.sendExplain')}</p> : null}
      <Failure failure={failure} />
      <Button type="submit" disabled={pending || english.trim().length < 3}>
        {t(asking ? 'community.sendNow' : 'community.send')}
      </Button>
    </form>
  );
}

function AnnouncementItem({ item }: { item: Announcement }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { pending, failure, run } = useAdminAction();
  return (
    <li className="space-y-2 py-4">
      <p dir="auto" className="break-words">
        {item.text_en}
      </p>
      {item.text_ur ? (
        <p dir="rtl" lang="ur" className="break-words text-muted-foreground">
          {item.text_ur}
        </p>
      ) : null}
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {format.dateTime(item.created_at)}
        {item.active ? null : <Tag tone="plain">{t('community.withdrawn')}</Tag>}
      </p>
      {item.active ? (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => void run('admin_withdraw_announcement', { p_id: item.id })}
        >
          {t('community.withdraw')}
        </Button>
      ) : null}
      <Failure failure={failure} />
    </li>
  );
}

function BadgeItem({ item }: { item: AdminBadge }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { pending, failure, run } = useAdminAction();
  const [threshold, setThreshold] = useState(String(item.threshold));
  const number = Number(threshold);
  const valid = Number.isInteger(number) && number >= 1 && number <= 10_000;
  const save = (active: boolean, value: number) =>
    run('admin_save_badge', { p_code: item.code, p_threshold: value, p_active: active });
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-sans font-bold">{t(`badges.names.${item.code}`)}</h3>
        {item.active ? null : <Tag tone="plain">{t('quotes.off')}</Tag>}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(`badges.rules.${item.code}`, { number: format.number(item.threshold) })}{' '}
        {t('community.holders', { number: format.number(item.holders) })}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save(item.active, number);
        }}
      >
        <div className="w-32">
          <TextField
            label={t('community.threshold')}
            inputMode="numeric"
            maxLength={5}
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={pending || !valid || number === item.threshold}
        >
          {t('common.save')}
        </Button>
        {item.active ? null : (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => void save(true, item.threshold)}
          >
            {t('community.badgeOn')}
          </Button>
        )}
      </form>
      {item.active ? (
        <ReasonAction
          label={t('community.badgeOff')}
          explain={t('community.badgeOffExplain')}
          disabled={pending}
          onConfirm={() => save(false, item.threshold)}
        />
      ) : null}
      <Failure failure={failure} />
    </li>
  );
}

export function CommunityPage() {
  const { t } = useTranslation();
  const query = useCommunity();
  return (
    <>
      <AdminHeading title={t('admin.community')} text={t('community.intro')} />
      {query.isError ? (
        <EmptyState
          failed
          title={t('catalogue.failedTitle')}
          text={t('errors.generic')}
          action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
        />
      ) : !query.data ? (
        <PageLoading />
      ) : (
        <div className="space-y-10">
          <section className="space-y-4">
            <h2 className="text-2xl font-extrabold">{t('community.announcements')}</h2>
            <Announce />
            {query.data.announcements.length > 0 ? (
              <ul className="divide-y surface px-5">
                {query.data.announcements.map((item) => (
                  <AnnouncementItem key={item.id} item={item} />
                ))}
              </ul>
            ) : null}
          </section>
          <section className="space-y-4">
            <h2 className="text-2xl font-extrabold">{t('badges.title')}</h2>
            <ul className="divide-y surface px-5">
              {query.data.badges.map((item) => (
                <BadgeItem key={item.code} item={item} />
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
