-- DEMO ONLY. Invented rows for a BCA student at GDC Bemina, so the feed has something to show
-- on this computer. Loaded only by scripts/dev-backend.mjs.
insert into public.materials (slug, title, description, material_type, university_id, college_id,
  subject_id, semester, exam_year, exam_session, provenance_status, uploader_display, object_key,
  mime_type, file_size_bytes, page_count, status, published_at)
select
  'demo-course-' || n,
  'Demo: ' || s.name || ' ' || (array['question paper', 'unit notes', 'model paper', 'mock test'])[k]
    || ', semester ' || (1 + n % 6),
  'Invented example, not real material.',
  (array['pyq', 'notes', 'model_paper', 'mock_test'])[k],
  u.id, case when n % 3 = 0 then null else c.id end, s.id, 1 + n % 6,
  case when k = 1 then 2020 + n % 6 end, case when k = 1 then 'Regular' end,
  case when k > 2 then 'team_created' else 'unverified' end,
  case when k > 2 then 'Tech Bytes Design Team' else 'Demo contributor' end,
  'demo-course/' || n, 'application/pdf', 250000 + n * 1000, 4 + n % 9, 'published',
  now() - make_interval(hours => n * 9)
from generate_series(1, 36) n
cross join lateral (select 1 + (n / 2) % 4 as k) kind
join public.subjects s on s.source_id =
  case when n % 3 = 1 then 'subj-physics' else 'subj-computer-applications' end
join public.colleges c on c.source_id = 'jk-kashmir-gdc-bemina'
join public.college_university_mappings m on m.college_id = c.id and m.is_default
join public.universities u on u.id = m.university_id;
