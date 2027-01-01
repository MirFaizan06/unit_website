import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Heart, Send, Share2, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Notice } from '@/components/common/Notice';
import { controlClass, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { errorKey } from '@/features/auth/errors';
import { useFormat } from '@/features/files/format';
import { MIN_NAME, useFindPeople, usePeople, type PersonCard } from '@/features/people/api';
import { PersonName } from '@/features/people/PersonName';
import { usePause } from '@/hooks/usePause';
import { parseEnv } from '@/lib/env';
import { rpc } from '@/lib/rpc';
import { cn } from '@/lib/utils';

const MAX_PEOPLE = 10;
const reaction = z.object({ liked: z.boolean(), like_count: z.number(), own: z.boolean() });
type Reaction = z.infer<typeof reaction>;

function LikeButton({ materialId, quiet }: { materialId: string; quiet: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const client = useQueryClient();
  const key = ['account', 'reaction', materialId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => rpc('my_reaction', { p_material: materialId }, reaction.nullable()),
  });
  const like = useMutation({
    mutationFn: (liked: boolean) =>
      rpc('set_liked', { p_material: materialId, p_liked: liked }, reaction),
    // Shows the result at once, then takes the server's own count, or goes back if refused.
    onMutate: async (liked) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Reaction>(key);
      if (before) {
        client.setQueryData(key, {
          ...before,
          liked,
          like_count: before.like_count + (liked ? 1 : -1),
        });
      }
      return before;
    },
    onSuccess: (result) => client.setQueryData(key, result),
    onError: (_error, _liked, before) => client.setQueryData(key, before),
  });
  if (!data) return null;
  if (data.own) {
    return (
      <p className="flex h-11 items-center gap-2 text-muted-foreground">
        <Heart aria-hidden className="size-4" />
        {t('reactions.likes', { number: format.number(data.like_count) })}
      </p>
    );
  }
  return (
    <div>
      <Button
        variant={quiet ? 'ghost' : 'outline'}
        size={quiet ? 'sm' : 'default'}
        aria-pressed={data.liked}
        disabled={like.isPending}
        aria-label={`${t('reactions.like')} ${format.number(data.like_count)}`}
        onClick={() => like.mutate(!data.liked)}
      >
        <Heart aria-hidden className={cn(data.liked && 'pop fill-current text-primary')} />
        <span className={cn(quiet && 'max-sm:sr-only')}>{t('reactions.like')}</span>
        <span className="text-muted-foreground">{format.number(data.like_count)}</span>
      </Button>
      {like.isError ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {t(errorKey(like.error))}
        </p>
      ) : null}
    </div>
  );
}

function SharePanel({ materialId }: { materialId: string }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const query = usePause(text.trim());
  const searching = query.length >= MIN_NAME;
  const followed = usePeople('following');
  const found = useFindPeople(query);
  const [chosen, setChosen] = useState<PersonCard[]>([]);
  const share = useMutation({
    mutationFn: () =>
      rpc(
        'share_material',
        { p_material: materialId, p_recipients: chosen.map((person) => person.id) },
        z.number(),
      ),
  });
  if (share.isSuccess) {
    return (
      <Notice tone="success">
        {t(share.data > 0 ? 'reactions.shared' : 'reactions.sharedBefore')}
      </Notice>
    );
  }
  const list = (searching ? found.data : followed.data) ?? [];
  // Chosen people stay in view while searching for the next one.
  const shown = [
    ...chosen,
    ...list.filter((item) => !chosen.some((other) => other.id === item.id)),
  ];
  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        share.mutate();
      }}
    >
      <TextField
        type="search"
        dir="auto"
        maxLength={80}
        label={t('people.findLabel')}
        hint={t('people.findHint')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <fieldset className="min-h-24 flex-1 overflow-y-auto">
        <legend className="sr-only">{t('reactions.chooseLegend')}</legend>
        {shown.map((person) => {
          const checked = chosen.some((item) => item.id === person.id);
          return (
            <label key={person.id} className="flex min-h-11 items-center gap-3 py-1.5">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                checked={checked}
                disabled={!checked && chosen.length >= MAX_PEOPLE}
                onChange={() =>
                  setChosen(
                    checked ? chosen.filter((item) => item.id !== person.id) : [...chosen, person],
                  )
                }
              />
              <span className="min-w-0">
                <PersonName name={person.display_name} verified={person.is_verified} />
                {person.university_name ? (
                  <bdi className="block text-sm text-muted-foreground">
                    {person.university_name}
                  </bdi>
                ) : null}
              </span>
            </label>
          );
        })}
        {searching && found.data?.length === 0 ? (
          <p role="status" className="text-muted-foreground">
            {t('people.nobody')}
          </p>
        ) : null}
        {(searching ? found : followed).isError ? (
          <Notice tone="error">{t('errors.generic')}</Notice>
        ) : null}
      </fieldset>
      {share.isError ? <Notice tone="error">{t(errorKey(share.error))}</Notice> : null}
      <Button type="submit" disabled={chosen.length === 0 || share.isPending}>
        {share.isPending ? t('common.working') : t('reactions.send', { number: chosen.length })}
      </Button>
    </form>
  );
}

/** The public page of the material. Whoever opens it still signs in, and sees the ad, to download. */
function ShareLink({ slug, title }: { slug: string; title: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'copied' | 'refused' | null>(null);
  const copied = state === 'copied';
  const field = useRef<HTMLInputElement>(null);
  const url = `${parseEnv(import.meta.env).VITE_APP_URL.replace(/\/$/, '')}/materials/${slug}`;
  const to = (address: string, values: Record<string, string>) =>
    `${address}?${new URLSearchParams(values)}`;
  const apps = [
    ['WhatsApp', to('https://wa.me/', { text: `${title}\n${url}` })],
    ['Telegram', to('https://t.me/share/url', { url, text: title })],
    ['Facebook', to('https://www.facebook.com/sharer/sharer.php', { u: url })],
    ['X', to('https://x.com/intent/tweet', { url, text: title })],
  ] as const;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      // The browser does not allow it here, so the link is selected to be copied by hand.
      field.current?.focus();
      field.current?.select();
      setState('refused');
    }
  };
  // Phones and some computers can hand the link to any installed app.
  const canHandOver = typeof navigator.share === 'function';
  return (
    <section>
      <h3 className="text-lg font-extrabold">{t('reactions.linkTitle')}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t('reactions.linkText')}</p>
      <div className="mt-3 flex gap-2">
        <input
          ref={field}
          readOnly
          dir="ltr"
          aria-label={t('reactions.linkLabel')}
          value={url}
          onFocus={(event) => event.target.select()}
          className={cn(controlClass, 'text-sm')}
        />
        <Button type="button" onClick={() => void copy()}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span role="status">{t(copied ? 'reactions.copied' : 'reactions.copy')}</span>
        </Button>
      </div>
      {state === 'refused' ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {t('reactions.copyByHand')}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {apps.map(([name, href]) => (
          <Button key={name} asChild variant="outline" size="sm">
            <a href={href} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          </Button>
        ))}
        {canHandOver ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            // Closing the phone's own sheet counts as an error, but nothing went wrong.
            onClick={() => void navigator.share({ title, url }).catch(() => undefined)}
          >
            <Send aria-hidden />
            {t('reactions.moreApps')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

type ShareProps = { materialId: string; slug: string; title: string; quiet: boolean };

/** A link for anyone, or a notification to a member. On purpose there is nowhere to write a message. */
function ShareButton({ materialId, slug, title, quiet }: ShareProps) {
  const { t } = useTranslation();
  const signedIn = useAuth().status === 'signedIn';
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant={quiet ? 'ghost' : 'outline'} size={quiet ? 'sm' : 'default'}>
          <Share2 aria-hidden />
          <span className={cn(quiet && 'max-sm:sr-only')}>{t('reactions.share')}</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-md flex-col gap-5 overflow-y-auto rounded-t-3xl bg-card p-6 sm:inset-y-0 sm:my-auto sm:h-fit sm:rounded-3xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="text-2xl font-extrabold">
                {t('reactions.shareTitle')}
              </Dialog.Title>
              <p className="truncate text-sm text-muted-foreground">
                <bdi>{title}</bdi>
              </p>
            </div>
            <Dialog.Close asChild>
              <Button variant="soft" size="icon" aria-label={t('common.close')}>
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <ShareLink slug={slug} title={title} />
          {signedIn ? (
            <section className="flex min-h-0 flex-col gap-3 border-t pt-5">
              <div>
                <h3 className="text-lg font-extrabold">{t('reactions.memberTitle')}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t('reactions.shareText')}</p>
              </div>
              <SharePanel materialId={materialId} />
            </section>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type ReactionBarProps = { materialId: string; slug: string; title: string; quiet?: boolean };

export function ReactionBar({ quiet = false, ...material }: ReactionBarProps) {
  const signedIn = useAuth().status === 'signedIn';
  return (
    <>
      {signedIn ? <LikeButton materialId={material.materialId} quiet={quiet} /> : null}
      <ShareButton {...material} quiet={quiet} />
    </>
  );
}
