import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/features/files/format';
import { locales, type Locale } from '@/i18n/locales';
import { cn } from '@/lib/utils';
import { Select } from '@/components/ui/select';
import { useAdminAction, useQuotes, type AdminQuote } from './api';
import { AdminHeading, Failure, QueryList, Tag } from './shared';

function QuoteForm({ quote, onClose }: { quote: AdminQuote | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { pending, failure, run } = useAdminAction();
  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const done = await run('admin_save_quote', {
      p_id: quote?.id ?? null,
      p_text: text('text'),
      p_attribution: text('attribution'),
      p_language: text('language'),
      p_active: form.get('active') === 'on',
      p_date: text('date') || null,
    });
    if (done) onClose();
  }
  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <Field label={t('quotes.text')}>
        {(props) => (
          <textarea
            {...props}
            name="text"
            dir="auto"
            rows={3}
            maxLength={300}
            defaultValue={quote?.quote_text}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      <TextField
        name="attribution"
        dir="auto"
        maxLength={120}
        label={t('quotes.attribution')}
        hint={t('quotes.attributionHint')}
        defaultValue={quote?.attribution ?? ''}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('quotes.language')}>
          {(props) => (
            <Select
              {...props}
              name="language"
              groups={[
                {
                  options: (Object.keys(locales) as Locale[]).map((item) => ({
                    id: item,
                    name: locales[item].label,
                  })),
                },
              ]}
              defaultValue={quote?.language_code ?? 'en'}
            />
          )}
        </Field>
        <TextField
          name="date"
          type="date"
          label={t('quotes.date')}
          hint={t('quotes.dateHint')}
          defaultValue={quote?.display_date ?? ''}
        />
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="active"
          className="size-5 accent-primary"
          defaultChecked={quote?.active ?? true}
        />
        {t('quotes.active')}
      </label>
      <Failure failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {t(pending ? 'common.working' : 'common.save')}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

export function QuotesPage() {
  const { t } = useTranslation();
  const format = useFormat();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <AdminHeading title={t('admin.quotes')} text={t('quotes.intro')} />
      <div className="mb-5">
        {open === 'new' ? (
          <div className="surface p-5">
            <QuoteForm quote={null} onClose={() => setOpen(null)} />
          </div>
        ) : (
          <Button variant="outline" onClick={() => setOpen('new')}>
            {t('quotes.add')}
          </Button>
        )}
      </div>
      <QueryList
        query={useQuotes()}
        emptyTitle={t('admin.emptyTitle')}
        emptyText={t('quotes.empty')}
      >
        {(quotes) => (
          <ul className="divide-y surface px-5">
            {quotes.map((quote) => (
              <li key={quote.id} className="py-4">
                {open === quote.id ? (
                  <QuoteForm quote={quote} onClose={() => setOpen(null)} />
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p dir="auto" className="break-words">
                        {quote.quote_text}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        {quote.attribution ? <bdi>{quote.attribution}</bdi> : null}
                        {quote.display_date ? format.date(quote.display_date) : null}
                        {quote.active ? null : <Tag tone="plain">{t('quotes.off')}</Tag>}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setOpen(quote.id)}>
                      {t('admin.edit')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}
