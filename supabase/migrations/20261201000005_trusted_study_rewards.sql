begin;

revoke insert (level, experience), update (level, experience), delete on public.pet_progress from public, anon, authenticated;
revoke insert, update on public.study_logs from public, anon, authenticated;
alter table public.study_logs add column server_timed boolean not null default false;

-- Point awards are part of the finish transaction. Browser callers cannot invoke
-- the older award function against an unverified historical record.
revoke execute on function public.award_study_points(uuid) from public, anon, authenticated;

create table public.reflection_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  fingerprint bytea not null,
  assessment jsonb not null check (public.valid_reflection_assessment(assessment)),
  created_at timestamptz not null default clock_timestamp(),
  used_log_id uuid,
  primary key (user_id, request_id)
);
create index reflection_reviews_age on public.reflection_reviews(created_at);
alter table public.reflection_reviews enable row level security;
revoke all on public.reflection_reviews from public, anon, authenticated;

create function public.reflection_review_fingerprint(p_log jsonb) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(jsonb_build_array(
    p_log->>'subject', btrim(p_log->>'topic'), btrim(p_log->>'body'),
    btrim(coalesce(p_log->>'question', '')), btrim(coalesce(p_log->>'answer', ''))
  )::text, 'UTF8'));
$$;

create function public.store_reflection_review(p_user uuid, p_request uuid, p_log jsonb, p_assessment jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reflection_reviews where (user_id, request_id) in (
    select user_id, request_id from public.reflection_reviews
    where created_at < now() - interval '24 hours'
    order by created_at limit 100 for update skip locked
  );
  insert into public.reflection_reviews(user_id, request_id, fingerprint, assessment)
  values(p_user, p_request, public.reflection_review_fingerprint(p_log), p_assessment)
  on conflict do nothing;
end;
$$;
revoke all on function public.reflection_review_fingerprint(jsonb), public.store_reflection_review(uuid,uuid,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.store_reflection_review(uuid,uuid,jsonb,jsonb) to service_role;

alter function public.save_lesson_reflection(jsonb) rename to save_timed_reflection_internal;
revoke all on function public.save_timed_reflection_internal(jsonb) from public, anon, authenticated;

create or replace function public.save_timed_reflection_internal(p_log jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  caller uuid := auth.uid();
  log_uuid uuid := (p_log->>'id')::uuid;
  time_bonus integer := 0;
  content_bonus integer;
  next_level integer;
  next_experience integer;
  levels_gained integer;
begin
  -- Content save acquires the per-user transaction lock and validates ownership.
  result := public.save_reflection_content_v1(p_log);
  content_bonus := (result->>'experienceGained')::integer;
  if content_bonus > 0 then
    -- Never use a duration supplied in the reflection payload. Standalone is zero.
    select case when sl.server_timed then least(30, sl.study_seconds / 300) else 0 end into time_bonus
      from public.study_logs sl where sl.id = log_uuid and sl.user_id = caller;
    update public.reflection_xp_awards set content_xp = content_bonus, time_xp = time_bonus,
      earned_at = clock_timestamp() where user_id = caller and log_id = log_uuid;
    next_level := (result->>'level')::integer;
    next_experience := (result->>'experience')::integer + time_bonus;
    levels_gained := (result->>'levelsGained')::integer;
    while next_experience >= 100 + greatest(0, next_level - 2) * 50 and next_level < 999 loop
      next_experience := next_experience - (100 + greatest(0, next_level - 2) * 50);
      next_level := next_level + 1;
      levels_gained := levels_gained + 1;
    end loop;
    update public.pet_progress set level = next_level, experience = next_experience,
      updated_at = clock_timestamp() where user_id = caller;
    result := jsonb_build_object('level', next_level, 'experience', next_experience,
      'experienceGained', content_bonus + time_bonus, 'levelsGained', levels_gained);
  end if;
  return result || jsonb_build_object('timeExperience', time_bonus);
end;
$$;

create function public.save_lesson_reflection(p_log jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  target_log uuid := (p_log->>'id')::uuid;
  review_id uuid;
  reviewed jsonb;
  sanitized jsonb := p_log - 'assessment' - 'reviewRequestId';
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261026));
  if p_log->>'reviewRequestId' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
    review_id := (p_log->>'reviewRequestId')::uuid;
    update public.reflection_reviews set used_log_id = target_log
      where user_id = caller and request_id = review_id
      and (used_log_id = target_log or (used_log_id is null and created_at >= now() - interval '24 hours'))
      and fingerprint = public.reflection_review_fingerprint(p_log)
      returning assessment into reviewed;
  end if;
  if reviewed is not null then
    sanitized := sanitized || jsonb_build_object('assessment', reviewed, 'responseSource', 'openai');
  end if;
  return public.save_timed_reflection_internal(sanitized) || jsonb_build_object('assessment', reviewed);
end;
$$;

create function public.study_reward_version() returns integer
language sql stable set search_path = '' as $$ select 1 $$;

create function public.edit_study_reflection(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.study_logs set body = btrim(p_body), feedback = '', reaction = '', question = '', answer = '',
    assessment = null, response_source = 'manual', updated_at = clock_timestamp()
    where id = p_id and user_id = auth.uid() and saved;
  if not found then raise exception 'Study log unavailable' using errcode = '42501'; end if;
end;
$$;

revoke all on function public.save_lesson_reflection(jsonb), public.study_reward_version(), public.edit_study_reflection(uuid,text)
  from public, anon, authenticated;
grant execute on function public.save_lesson_reflection(jsonb), public.study_reward_version(), public.edit_study_reflection(uuid,text)
  to authenticated;

commit;
