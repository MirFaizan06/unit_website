-- Changes asked for after the first trial: the stream decides the major, CT papers are switched
-- off until their titles are known, and the feed keeps to the person's own subjects.

alter table public.programmes add column major_subject_id uuid references public.subjects (id);
alter table public.student_academic_profiles
  add column major_subject_id uuid references public.subjects (id);
create index on public.student_academic_profiles (major_subject_id);

-- For a stream with several possible majors: where its majors come from.
create table public.programme_streams (
  programme_id uuid not null references public.programmes (id),
  stream_id uuid not null references public.streams (id),
  primary key (programme_id, stream_id)
);
create index on public.programme_streams (stream_id);
alter table public.programme_streams enable row level security;

-- One major if the stream has only one, else those of its area, else every subject.
create function public.majors_for_programme(p_programme_id uuid default null)
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name from public.subjects s
  left join public.programmes p on p.id = p_programme_id
  where s.status = 'active' and case
    when p.major_subject_id is not null then s.id = p.major_subject_id
    when exists (select 1 from public.programme_streams where programme_id = p_programme_id) then
      exists (select 1 from public.programme_streams ps
        join public.subject_streams ss on ss.stream_id = ps.stream_id
        where ps.programme_id = p_programme_id and ss.subject_id = s.id)
    else true end
  order by s.name;
$$;

-- CT 1 to CT 3 are paper titles inside the major, not subjects. There is no list of them yet.
create or replace function private.slots_for_semester(p_semester int) returns text[]
language sql immutable set search_path = '' as $$
  select case
    when p_semester between 1 and 2 then array['MINOR', 'VAC1', 'VAC2', 'MD', 'AEC', 'SKILL']
    when p_semester = 3 then array['MINOR', 'MD', 'AEC', 'SKILL']
    when p_semester between 4 and 10 then array['MINOR']
    else array[]::text[]
  end;
$$;

drop function public.save_student_profile(uuid, int, uuid, text, uuid, jsonb, boolean);
create function public.save_student_profile(
  p_university_id uuid,
  p_semester int,
  p_college_id uuid default null,
  p_college_other text default null,
  p_programme_id uuid default null,
  p_slots jsonb default '{}',
  p_accept_terms boolean default false,
  p_major_subject_id uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_college_other text := nullif(btrim(p_college_other), '');
  v_allowed text[] := private.slots_for_semester(p_semester);
  v_slot text;
  v_subject uuid;
  v_previous public.student_academic_profiles;
  v_major uuid;
begin
  v_user := private.claim_account_type('student', p_accept_terms);
  perform private.check_place(p_university_id, p_college_id, v_college_other);
  if p_semester is null or p_semester not between 1 and 10 then
    raise exception 'SEMESTER_REQUIRED';
  end if;
  if p_programme_id is not null and not exists (
    select 1 from public.programmes where id = p_programme_id and status = 'active'
      and (university_id is null or university_id = p_university_id)) then
    raise exception 'PROGRAMME_INVALID';
  end if;
  -- Minor, VAC, MD, AEC and SKILL belong to bachelor's courses.
  if exists (select 1 from public.programmes
    where id = p_programme_id and level = 'postgraduate') then
    v_allowed := '{}';
  end if;
  -- A stream such as BCA decides the major. Otherwise the student's own choice is checked.
  v_major := coalesce(
    (select major_subject_id from public.programmes where id = p_programme_id), p_major_subject_id);
  if v_major is not null and not exists (
    select 1 from public.majors_for_programme(p_programme_id) m where m.id = v_major) then
    raise exception 'SUBJECT_INVALID';
  end if;

  p_slots := jsonb_strip_nulls(coalesce(p_slots, '{}'));
  for v_slot in select jsonb_object_keys(p_slots) loop
    if v_slot <> all (v_allowed) then
      raise exception 'SLOT_NOT_ALLOWED';
    end if;
  end loop;
  foreach v_slot in array v_allowed loop
    v_subject := (p_slots ->> v_slot)::uuid;
    if exists (
      select 1 from public.programme_subject_options
      where programme_id = p_programme_id and semester = p_semester
        and slot_code = v_slot and active) then
      if v_subject is null then
        if exists (
          select 1 from public.programme_subject_options
          where programme_id = p_programme_id and semester = p_semester
            and slot_code = v_slot and active and required) then
          raise exception 'SLOT_REQUIRED';
        end if;
      elsif not exists (
        select 1 from public.programme_subject_options
        where programme_id = p_programme_id and semester = p_semester
          and slot_code = v_slot and active and subject_id = v_subject) then
        raise exception 'SUBJECT_INVALID';
      end if;
    elsif v_subject is not null and not exists (
      select 1 from public.subjects where id = v_subject and status = 'active') then
      raise exception 'SUBJECT_INVALID';
    end if;
  end loop;

  select * into v_previous from public.student_academic_profiles where user_id = v_user;
  if v_previous.user_id is not null and (
    v_previous.university_id, v_previous.college_id, v_previous.college_other, v_previous.programme_id
  ) is distinct from (p_university_id, p_college_id, v_college_other, p_programme_id) then
    insert into public.academic_affiliation_history (user_id, previous)
    values (v_user, jsonb_build_object(
      'university_id', v_previous.university_id, 'college_id', v_previous.college_id,
      'college_other', v_previous.college_other, 'programme_id', v_previous.programme_id));
  end if;

  insert into public.student_academic_profiles as s (
    user_id, university_id, college_id, college_other, semester, programme_id,
    minor_subject_id, vac1_subject_id, vac2_subject_id, md_subject_id, aec_subject_id,
    skill_subject_id, major_subject_id, major_ct1_subject_id, major_ct2_subject_id,
    major_ct3_subject_id,
    onboarding_completed_at)
  values (
    v_user, p_university_id, p_college_id, v_college_other, p_semester, p_programme_id,
    (p_slots ->> 'MINOR')::uuid, (p_slots ->> 'VAC1')::uuid, (p_slots ->> 'VAC2')::uuid,
    (p_slots ->> 'MD')::uuid, (p_slots ->> 'AEC')::uuid, (p_slots ->> 'SKILL')::uuid,
    v_major, null, null, null, now())
  on conflict (user_id) do update set
    university_id = excluded.university_id, college_id = excluded.college_id,
    college_other = excluded.college_other, semester = excluded.semester,
    programme_id = excluded.programme_id, minor_subject_id = excluded.minor_subject_id,
    vac1_subject_id = excluded.vac1_subject_id, vac2_subject_id = excluded.vac2_subject_id,
    md_subject_id = excluded.md_subject_id, aec_subject_id = excluded.aec_subject_id,
    skill_subject_id = excluded.skill_subject_id,
    major_subject_id = excluded.major_subject_id,
    major_ct1_subject_id = excluded.major_ct1_subject_id,
    major_ct2_subject_id = excluded.major_ct2_subject_id,
    major_ct3_subject_id = excluded.major_ct3_subject_id,
    onboarding_completed_at = coalesce(s.onboarding_completed_at, now());
end $$;

create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'bio', p.bio,
    'account_type', p.account_type,
    'account_status', p.account_status,
    'is_verified', p.is_verified,
    'is_public', p.is_public,
    'can_upload', private.user_can_upload(p.id),
    'onboarded', p.account_type = 'admin' or s.onboarding_completed_at is not null
      or t.user_id is not null,
    'student', case when s.user_id is not null then jsonb_build_object(
      'university_id', s.university_id, 'university_name', u.name,
      'college_id', s.college_id, 'college_name', coalesce(c.name, s.college_other),
      'college_other', s.college_other, 'semester', s.semester, 'programme_id', s.programme_id,
      'programme_name', (select name from public.programmes where id = s.programme_id),
      'major_subject_id', s.major_subject_id,
      'major_name', (select name from public.subjects where id = s.major_subject_id),
      'slots', jsonb_strip_nulls(jsonb_build_object(
        'MINOR', s.minor_subject_id, 'VAC1', s.vac1_subject_id, 'VAC2', s.vac2_subject_id,
        'MD', s.md_subject_id, 'AEC', s.aec_subject_id, 'SKILL', s.skill_subject_id))) end,
    'teacher', case when t.user_id is not null then jsonb_build_object(
      'activation_status', t.activation_status, 'verification_status', t.verification_status,
      'bio', t.professional_bio,
      'places', (
        select jsonb_agg(place) from (
          select jsonb_build_object(
            'university_id', ts.university_id, 'university_name', min(tu.name),
            'college_id', ts.college_id, 'college_other', ts.college_other,
            'college_name', coalesce(min(tc.name), ts.college_other),
            'subject_ids', jsonb_agg(ts.subject_id order by ts.subject_id)) as place
          from public.teacher_subjects ts
          join public.universities tu on tu.id = ts.university_id
          left join public.colleges tc on tc.id = ts.college_id
          where ts.teacher_id = p.id
          group by ts.university_id, ts.college_id, ts.college_other) places)) end)
  from public.profiles p
  left join public.student_academic_profiles s on s.user_id = p.id
  left join public.universities u on u.id = s.university_id
  left join public.colleges c on c.id = s.college_id
  left join public.teacher_profiles t on t.user_id = p.id
  where p.id = (select auth.uid());
$$;

-- Points: major 45 or another own subject 35, semester 25, own college 20 or else own
-- university 12, programme 10, following 12, newness up to 10, already downloaded -15.
-- The same college or university is not enough on its own, unless no subject is known yet:
-- otherwise a computing student is shown whatever else their college teaches.
-- With p_latest everything is listed, newest first.
drop function public.my_feed(timestamptz, numeric, uuid, int);
create function public.my_feed(p_as_of timestamptz default null, p_after_score numeric default null,
  p_after_id uuid default null, p_limit int default 20, p_type text default null,
  p_semester int default null, p_college uuid default null, p_latest boolean default false)
returns table (id uuid, slug text, title text, material_type text, semester smallint,
  exam_year smallint, exam_session text, subject_name text, college_name text,
  university_name text, uploader_display text, download_count bigint, cursor_at text,
  score numeric, reasons text[], as_of text, description text, page_count int,
  like_count bigint, liked boolean, saved boolean, uploader_id uuid, uploader_verified boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
  v_as_of timestamptz := least(coalesce(p_as_of, now()), now());
begin
  return query
  with me as (
    select s.university_id, s.college_id, s.semester, s.programme_id, s.major_subject_id as major,
      array_remove(array[s.minor_subject_id, s.vac1_subject_id, s.vac2_subject_id,
        s.md_subject_id, s.aec_subject_id, s.skill_subject_id], null) as subjects
    from public.student_academic_profiles s where s.user_id = v_user),
  taught as (select * from public.teacher_subjects where teacher_id = v_user),
  known as (select exists (select 1 from taught)
    or exists (select 1 from me where major is not null or cardinality(subjects) > 0) as subjects),
  matched as (
    select m.*,
      exists (select 1 from me where me.major = m.subject_id) as by_major,
      exists (select 1 from me where m.subject_id = any (me.subjects))
        or exists (select 1 from taught where taught.subject_id = m.subject_id) as by_subject,
      exists (select 1 from me where me.semester = m.semester) as by_semester,
      exists (select 1 from me where me.college_id = m.college_id)
        or exists (select 1 from taught where taught.college_id = m.college_id) as by_college,
      exists (select 1 from me where me.university_id = m.university_id)
        or exists (select 1 from taught where taught.university_id = m.university_id)
        as by_university,
      exists (select 1 from me where me.programme_id = m.programme_id) as by_programme,
      (private.credited_uploader(m.uploader_id) is not null
        and m.provenance_status <> 'team_created'
        and exists (select 1 from public.follows f
          where f.follower_id = v_user and f.following_id = m.uploader_id)
        and private.can_see(v_user, m.uploader_id)) as by_following,
      exists (select 1 from public.material_download_events d
        where d.user_id = v_user and d.material_id = m.id and d.status = 'started'
          and d.created_at <= v_as_of) as downloaded
    from public.materials m
    where m.status = 'published' and m.published_at <= v_as_of
      and m.uploader_id is distinct from v_user
      and (p_type is null or m.material_type = p_type)
      and (p_semester is null or m.semester = p_semester)
      and (p_college is null or m.college_id = p_college)
      and not exists (select 1 from public.material_dismissals x
        where x.user_id = v_user and x.material_id = m.id)),
  scored as (
    select matched.*,
      (case when p_latest then extract(epoch from published_at) else
        case when by_major then 45 when by_subject then 35 else 0 end
        + case when by_semester then 25 else 0 end
        + case when by_college then 20 when by_university then 12 else 0 end
        + case when by_programme then 10 else 0 end
        + case when by_following then 12 else 0 end - case when downloaded then 15 else 0 end
        + greatest(0, 10 - extract(epoch from v_as_of - published_at) / 86400 / 9)
        end)::numeric(20, 4) as points
    from matched, known
    where p_latest or by_major or by_subject or by_programme or by_following
      or ((by_college or by_university) and not known.subjects)),
  page as (
    select * from scored r
    where p_after_score is null or (r.points, r.id) < (p_after_score, p_after_id)
    order by r.points desc, r.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50))
  select r.id, r.slug, r.title, r.material_type, r.semester, r.exam_year, r.exam_session,
    s.name, c.name, u.name, r.uploader_display, r.download_count, r.published_at::text, r.points,
    array_remove(array[
      case when r.by_major then 'major' when r.by_subject then 'subject' end,
      case when r.by_semester then 'semester' end,
      case when r.by_college then 'college' when r.by_university then 'university' end,
      case when r.by_programme then 'programme' end,
      case when r.by_following then 'following' end], null),
    v_as_of::text, r.description, r.page_count::int, r.like_count::bigint,
    exists (select 1 from public.material_likes l
      where l.user_id = v_user and l.material_id = r.id),
    exists (select 1 from public.material_saves k
      where k.user_id = v_user and k.material_id = r.id),
    person.id, coalesce(person.is_verified, false)
  from page r
  join public.subjects s on s.id = r.subject_id
  join public.universities u on u.id = r.university_id
  left join public.colleges c on c.id = r.college_id
  left join public.profiles person on person.id = private.credited_uploader(r.uploader_id)
    and r.provenance_status <> 'team_created' and private.can_see(v_user, person.id)
  order by r.points desc, r.id desc;
end $$;

revoke execute on function public.my_feed, public.save_student_profile,
  public.majors_for_programme from public, anon;
grant execute on function public.my_feed, public.save_student_profile,
  public.majors_for_programme to authenticated;
