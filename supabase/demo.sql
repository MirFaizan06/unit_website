-- DEMO ONLY. Invented rows for trying the catalogue on this computer. No files exist behind
-- them. Loaded by scripts/dev-backend.mjs and the tests, never by "supabase db push".
insert into public.materials (slug, title, description, material_type, university_id, college_id,
  subject_id, semester, exam_year, exam_session, provenance_status, uploader_display, object_key,
  mime_type, file_size_bytes, page_count, status, published_at)
select
  'demo-' || n,
  'Demo: ' || s.name || ' ' || (array['question paper', 'unit notes', 'model paper', 'mock test'])[k],
  'Invented example, not real material.',
  (array['pyq', 'notes', 'model_paper', 'mock_test'])[k],
  u.id, case when n % 5 = 0 then null else c.id end, s.id,
  1 + n % 6,
  case when k = 1 then 2018 + n % 7 end,
  case when k = 1 then 'Regular' end,
  case when k > 2 then 'team_created' else 'unverified' end,
  case when k > 2 then 'Tech Bytes Design Team' else 'Demo contributor' end,
  'demo/' || n, 'application/pdf', 250000 + n * 1000, 4 + n % 9,
  case when n > 45 then (array['pending_review', 'hidden', 'rejected'])[n - 45] else 'published' end,
  timestamptz '2026-12-01 08:00+00' - make_interval(hours => (n / 2) * 7)
from generate_series(1, 48) n
cross join lateral (select 1 + n % 4 as k) kind
join lateral (select id, name from public.subjects order by name offset n % 12 limit 1) s on true
join lateral (
  select m.college_id as id, m.university_id from public.college_university_mappings m
  where m.is_default order by m.source_id offset n % 12 limit 1) c on true
join public.universities u on u.id = c.university_id;
