begin;

alter table public.reflection_xp_awards
  add column content_xp integer not null default 0 check(content_xp between 0 and 35),
  add column time_xp integer not null default 0 check(time_xp between 0 and 30),
  add column earned_at timestamptz;
create index reflection_xp_awards_week_idx on public.reflection_xp_awards(user_id, earned_at);

-- Keep the validated, idempotent content transaction; only this wrapper is callable.
alter function public.save_lesson_reflection(jsonb) rename to save_reflection_content_v1;
revoke all on function public.save_reflection_content_v1(jsonb) from public, anon, authenticated;

create function public.reflection_time_version() returns integer
language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  return 1;
end;
$$;

create function public.save_lesson_reflection(p_log jsonb) returns jsonb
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
    select least(30, greatest(0, floor(sl.study_seconds / 300.0)::integer)) into time_bonus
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
revoke all on function public.save_lesson_reflection(jsonb), public.reflection_time_version() from public, anon;
grant execute on function public.save_lesson_reflection(jsonb), public.reflection_time_version() to authenticated;
commit;
