import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { matchesSearch } from '@/features/taxonomy/search';
import { useUniversities } from '@/features/taxonomy/api';
import { Select } from '@/components/ui/select';
import {
  listTables,
  useAdminAction,
  useLinks,
  useList,
  type ListEntry,
  type ListKind,
} from './api';
import { AdminHeading, Failure, QueryList, ReasonAction, Tag } from './shared';

const SHOWN = 40;

function Links({ college }: { college: ListEntry }) {
  const { t } = useTranslation();
  const links = useLinks(college.id);
  const universities = useUniversities();
  const [universityId, setUniversityId] = useState<string | null>(null);
  const { pending, failure, run } = useAdminAction();
  const linked = new Set(links.data?.map((link) => link.university_id));
  const nameOf = (id: string) => universities.data?.find((item) => item.id === id)?.name ?? id;
  const set = (university: string, on: boolean, source: string) =>
    run('admin_set_link', {
      p_college: college.id,
      p_university: university,
      p_linked: on,
      p_source: source || null,
    });
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-sans font-bold">{t('admin.linkedTo')}</h3>
      {links.data?.length === 0 ? (
        <p className="text-muted-foreground">{t('admin.noLinks')}</p>
      ) : null}
      <ul className="space-y-3">
        {links.data?.map((link) => (
          <li key={link.university_id + link.relationship} className="space-y-2">
            <bdi className="block">{nameOf(link.university_id)}</bdi>
            {link.source_note ? (
              <bdi className="block text-sm text-muted-foreground">{link.source_note}</bdi>
            ) : null}
            <ReasonAction
              label={t('admin.endLink')}
              explain={t('admin.explain.endLink')}
              disabled={pending}
              onConfirm={(note) => set(link.university_id, false, note)}
            />
          </li>
        ))}
      </ul>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const source = String(new FormData(form).get('source') ?? '').trim();
          if (!universityId) return;
          void set(universityId, true, source).then((done) => {
            if (!done) return;
            form.reset();
            setUniversityId(null);
          });
        }}
      >
        <Field label={t('admin.linkTo')}>
          {(props) => (
            <Combobox
              {...props}
              groups={[
                { options: (universities.data ?? []).filter((item) => !linked.has(item.id)) },
              ]}
              value={universityId}
              placeholder={t('admin.chooseUniversity')}
              searchPlaceholder={t('place.searchUniversity')}
              onSelect={setUniversityId}
            />
          )}
        </Field>
        <TextField
          name="source"
          dir="auto"
          maxLength={300}
          label={t('admin.source')}
          hint={t('admin.sourceHint')}
        />
        <Button
          type="submit"
          variant="outline"
          className="justify-self-start"
          disabled={pending || !universityId}
        >
          {t('admin.addLink')}
        </Button>
      </form>
      <Failure failure={failure} />
    </section>
  );
}

type EntryFormProps = { kind: ListKind; entry: ListEntry | null; onClose: () => void };

function EntryForm({ kind, entry, onClose }: EntryFormProps) {
  const { t } = useTranslation();
  const { pending, failure, run } = useAdminAction();
  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const done = await run('admin_save_entry', {
      p_kind: kind,
      p_id: entry?.id ?? null,
      p_name: String(form.get('name') ?? ''),
      p_active: form.get('active') === 'on',
      p_aliases:
        kind === 'college'
          ? String(form.get('aliases') ?? '')
              .split(',')
              .map((alias) => alias.trim())
              .filter(Boolean)
          : null,
    });
    if (done) onClose();
  }
  return (
    <div className="space-y-5">
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <TextField
          name="name"
          dir="auto"
          maxLength={120}
          label={t('admin.entryName')}
          defaultValue={entry?.name}
        />
        {kind === 'college' ? (
          <TextField
            name="aliases"
            dir="auto"
            label={t('admin.aliases')}
            hint={t('admin.aliasesHint')}
            defaultValue={entry?.aliases?.join(', ')}
          />
        ) : null}
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="active"
            className="size-5 accent-primary"
            defaultChecked={entry?.status !== 'inactive'}
          />
          {t('admin.offered')}
        </label>
        <Failure failure={failure} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? t('common.working') : t('common.save')}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
      {kind === 'college' && entry ? <Links college={entry} /> : null}
    </div>
  );
}

export function ListsPage() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<ListKind>('college');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useList(kind);
  const matches = (list.data ?? []).filter((entry) =>
    matchesSearch([entry.name, ...(entry.aliases ?? [])].join(' '), search),
  );
  return (
    <>
      <AdminHeading title={t('admin.lists')} text={t('admin.listsText')} />
      <div className="mb-5 grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <Field label={t('admin.list')}>
          {(props) => (
            <Select
              {...props}
              groups={[
                {
                  options: (Object.keys(listTables) as ListKind[]).map((item) => ({
                    id: item,
                    name: t(`admin.kinds.${item}`),
                  })),
                },
              ]}
              value={kind}
              onSelect={(id) => {
                setKind(id as ListKind);
                setOpen(null);
              }}
            />
          )}
        </Field>
        <TextField
          type="search"
          dir="auto"
          label={t('common.search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="mb-5">
        {open === 'new' ? (
          <div className="surface p-5">
            <EntryForm key={kind} kind={kind} entry={null} onClose={() => setOpen(null)} />
          </div>
        ) : (
          <Button variant="outline" onClick={() => setOpen('new')}>
            {t('admin.add')}
          </Button>
        )}
      </div>
      <QueryList
        query={{ ...list, data: list.data ? matches : undefined } as typeof list}
        emptyTitle={t('catalogue.noMatchTitle')}
        emptyText={t('admin.noEntries')}
      >
        {(entries) => (
          <>
            <ul className="divide-y surface px-5">
              {entries.slice(0, SHOWN).map((entry) => (
                <li key={entry.id} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <bdi className="break-words">{entry.name}</bdi>
                      {entry.status === 'inactive' ? (
                        <Tag tone="plain">{t('admin.retired')}</Tag>
                      ) : null}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open === entry.id}
                      aria-label={t('admin.editNamed', { name: entry.name })}
                      onClick={() => setOpen(open === entry.id ? null : entry.id)}
                    >
                      {t('admin.edit')}
                    </Button>
                  </div>
                  {open === entry.id ? (
                    <div className="py-4">
                      <EntryForm kind={kind} entry={entry} onClose={() => setOpen(null)} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {entries.length > SHOWN ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {t('admin.moreEntries', { shown: SHOWN, number: entries.length })}
              </p>
            ) : null}
          </>
        )}
      </QueryList>
    </>
  );
}
