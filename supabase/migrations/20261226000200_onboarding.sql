-- Phase 2: onboarding. The browser cannot write these tables directly; it calls
-- the functions below, which check everything again. Errors are short codes that
-- the interface translates.

create table public.academic_affiliation_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  previous jsonb not null,
  changed_at timestamptz not null default now()
);
create index on public.academic_affiliation_history (user_id, changed_at desc);
alter table public.academic_affiliation_history enable row level security;
create policy read_own_or_admin on public.academic_affiliation_history for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.academic_affiliation_history to authenticated;

create function private.slots_for_semester(p_semester int) returns text[]
language sql immutable set search_path = '' as $$
  select case
    when p_semester between 1 and 2 then array['MINOR', 'VAC1', 'VAC2', 'MD', 'AEC', 'SKILL']
    when p_semester = 3 then array['MINOR', 'MD', 'AEC', 'SKILL']
    when p_semester between 4 and 10 then array['MINOR', 'MAJOR_CT1', 'MAJOR_CT2', 'MAJOR_CT3']
    else array[]::text[]
  end;
$$;

-- Sets the account type once. It can never become admin here, and never changes later.
create function private.claim_account_type(p_type text, p_accept_terms boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = v_user for update;
  if v_profile.id is null or v_profile.account_status <> 'active' then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_type not in ('student', 'teacher')
    or (v_profile.account_type is not null and v_profile.account_type <> p_type) then
    raise exception 'ACCOUNT_TYPE_FIXED';
  end if;
  if v_profile.terms_accepted_at is null and p_accept_terms is not true then
    raise exception 'TERMS_REQUIRED';
  end if;
  update public.profiles set
    account_type = p_type,
    terms_version = coalesce(terms_version, 'draft-1'),
    terms_accepted_at = coalesce(terms_accepted_at, now())
  where id = v_user;
  return v_user;
end $$;

create function private.check_place(p_university uuid, p_college uuid, p_college_other text)
returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (
    select 1 from public.universities where id = p_university and status = 'active') then
    raise exception 'UNIVERSITY_REQUIRED';
  end if;
  if p_college is not null and p_college_other is not null then
    raise exception 'COLLEGE_INVALID';
  end if;
  if p_college is not null and not exists (
    select 1 from public.colleges where id = p_college and status = 'active') then
    raise exception 'COLLEGE_INVALID';
  end if;
  if p_college_other is not null and char_length(p_college_other) not between 2 and 200 then
    raise exception 'COLLEGE_INVALID';
  end if;
end $$;

-- A slot is required once its options have been set up for the programme. Until
-- then any subject may be picked, or none, so nobody is forced to enter a false one.
create function public.save_student_profile(
  p_university_id uuid,
  p_semester int,
  p_college_id uuid default null,
  p_college_other text default null,
  p_programme_id uuid default null,
  p_slots jsonb default '{}',
  p_accept_terms boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_college_other text := nullif(btrim(p_college_other), '');
  v_allowed text[] := private.slots_for_semester(p_semester);
  v_slot text;
  v_subject uuid;
  v_previous public.student_academic_profiles;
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
    skill_subject_id, major_ct1_subject_id, major_ct2_subject_id, major_ct3_subject_id,
    onboarding_completed_at)
  values (
    v_user, p_university_id, p_college_id, v_college_other, p_semester, p_programme_id,
    (p_slots ->> 'MINOR')::uuid, (p_slots ->> 'VAC1')::uuid, (p_slots ->> 'VAC2')::uuid,
    (p_slots ->> 'MD')::uuid, (p_slots ->> 'AEC')::uuid, (p_slots ->> 'SKILL')::uuid,
    (p_slots ->> 'MAJOR_CT1')::uuid, (p_slots ->> 'MAJOR_CT2')::uuid,
    (p_slots ->> 'MAJOR_CT3')::uuid, now())
  on conflict (user_id) do update set
    university_id = excluded.university_id, college_id = excluded.college_id,
    college_other = excluded.college_other, semester = excluded.semester,
    programme_id = excluded.programme_id, minor_subject_id = excluded.minor_subject_id,
    vac1_subject_id = excluded.vac1_subject_id, vac2_subject_id = excluded.vac2_subject_id,
    md_subject_id = excluded.md_subject_id, aec_subject_id = excluded.aec_subject_id,
    skill_subject_id = excluded.skill_subject_id,
    major_ct1_subject_id = excluded.major_ct1_subject_id,
    major_ct2_subject_id = excluded.major_ct2_subject_id,
    major_ct3_subject_id = excluded.major_ct3_subject_id,
    onboarding_completed_at = coalesce(s.onboarding_completed_at, now());
end $$;

-- p_places: [{ university_id, college_id | college_other, subject_ids: [...] }]
create function public.save_teacher_profile(
  p_places jsonb,
  p_bio text default null,
  p_accept_terms boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_place jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  v_user := private.claim_account_type('teacher', p_accept_terms);
  if jsonb_typeof(p_places) is distinct from 'array'
    or jsonb_array_length(p_places) not between 1 and 5 then
    raise exception 'PLACE_REQUIRED';
  end if;
  if char_length(p_bio) > 500 then
    raise exception 'BIO_TOO_LONG';
  end if;

  insert into public.teacher_profiles (user_id, professional_bio)
  values (v_user, nullif(btrim(p_bio), ''))
  on conflict (user_id) do update set professional_bio = excluded.professional_bio;

  select coalesce(jsonb_agg(to_jsonb(t) - 'id' order by to_jsonb(t) - 'id'), '[]') into v_before
  from public.teacher_subjects t where teacher_id = v_user;
  delete from public.teacher_subjects where teacher_id = v_user;

  for v_place in select * from jsonb_array_elements(p_places) loop
    perform private.check_place(
      (v_place ->> 'university_id')::uuid, (v_place ->> 'college_id')::uuid,
      nullif(btrim(v_place ->> 'college_other'), ''));
    if jsonb_typeof(v_place -> 'subject_ids') is distinct from 'array'
      or jsonb_array_length(v_place -> 'subject_ids') not between 1 and 15 then
      raise exception 'SUBJECT_REQUIRED';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(v_place -> 'subject_ids') as wanted (id)
      left join public.subjects s on s.id = wanted.id::uuid and s.status = 'active'
      where s.id is null) then
      raise exception 'SUBJECT_INVALID';
    end if;
    insert into public.teacher_subjects
      (teacher_id, university_id, college_id, college_other, subject_id)
    select v_user, (v_place ->> 'university_id')::uuid, (v_place ->> 'college_id')::uuid,
      nullif(btrim(v_place ->> 'college_other'), ''), wanted.id::uuid
    from jsonb_array_elements_text(v_place -> 'subject_ids') as wanted (id)
    on conflict do nothing;
  end loop;

  select coalesce(jsonb_agg(to_jsonb(t) - 'id' order by to_jsonb(t) - 'id'), '[]') into v_after
  from public.teacher_subjects t where teacher_id = v_user;
  if v_before <> '[]' and v_before <> v_after then
    insert into public.academic_affiliation_history (user_id, previous)
    values (v_user, jsonb_build_object('places', v_before));
    -- The tick vouches for the old affiliation, so a change sends it back for checking.
    update public.teacher_profiles set verification_status = 'pending'
    where user_id = v_user and verification_status = 'verified';
    update public.profiles set is_verified = false where id = v_user and is_verified;
  end if;
end $$;

-- Everything the interface needs about the signed-in person, in one request.
create function public.my_account() returns jsonb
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
      'slots', jsonb_strip_nulls(jsonb_build_object(
        'MINOR', s.minor_subject_id, 'VAC1', s.vac1_subject_id, 'VAC2', s.vac2_subject_id,
        'MD', s.md_subject_id, 'AEC', s.aec_subject_id, 'SKILL', s.skill_subject_id,
        'MAJOR_CT1', s.major_ct1_subject_id, 'MAJOR_CT2', s.major_ct2_subject_id,
        'MAJOR_CT3', s.major_ct3_subject_id))) end,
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

revoke execute on all functions in schema private from public;
revoke execute on function public.save_student_profile, public.save_teacher_profile,
  public.my_account from public, anon;
grant execute on function public.save_student_profile, public.save_teacher_profile,
  public.my_account to authenticated;
