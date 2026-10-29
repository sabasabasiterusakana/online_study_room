begin;

alter table public.study_logs
  add column if not exists reaction text not null default '' check (char_length(reaction) <= 200),
  add column if not exists question text not null default '' check (char_length(question) <= 200),
  add column if not exists answer text not null default '' check (char_length(answer) <= 700),
  add column if not exists response_source text check (response_source in ('openai', 'manual'));

-- No learning text is stored in the usage ledger. Retain reservations on account
-- deletion so deleting/recreating accounts cannot reset the shared monthly cap.
create table public.reflection_api_usage (
  request_id uuid primary key,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index reflection_api_usage_date_idx on public.reflection_api_usage(created_at);
create index reflection_api_usage_user_date_idx on public.reflection_api_usage(user_id, created_at);
alter table public.reflection_api_usage enable row level security;
revoke all on public.reflection_api_usage from anon, authenticated;

create function public.reserve_reflection_call(p_request_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  day_start timestamptz := date_trunc('day', clock_timestamp() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
  month_start timestamptz := date_trunc('month', clock_timestamp() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
begin
  if caller is null or p_request_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- Serialize reservations across server instances, including duplicate requests.
  perform pg_advisory_xact_lock(20261026, 1);
  delete from public.reflection_api_usage where created_at < clock_timestamp() - interval '90 days';
  if exists(select 1 from public.reflection_api_usage where request_id = p_request_id) then return 'duplicate'; end if;
  if (select count(*) from public.reflection_api_usage where created_at >= month_start) >= 500 then return 'monthly_limit'; end if;
  if (select count(*) from public.reflection_api_usage where user_id = caller and created_at >= day_start) >= 20 then return 'daily_limit'; end if;
  insert into public.reflection_api_usage(request_id, user_id) values (p_request_id, caller);
  -- Each attempt reserves USD 0.002; failures are not refunded. 500 = USD 1.
  return 'allowed';
end;
$$;
revoke all on function public.reserve_reflection_call(uuid) from public, anon;
grant execute on function public.reserve_reflection_call(uuid) to authenticated;

-- Award reflection XP once per log, even if saving is retried after a lost reply.
create table public.reflection_xp_awards (
  user_id uuid not null references auth.users(id) on delete cascade,
  log_id uuid not null,
  primary key(user_id, log_id)
);
alter table public.reflection_xp_awards enable row level security;
revoke all on public.reflection_xp_awards from anon, authenticated;
insert into public.reflection_xp_awards(user_id, log_id)
select user_id, id from public.study_logs where saved and btrim(body) <> '';

create function public.save_lesson_reflection(p_log jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  log_id uuid := (p_log->>'id')::uuid;
  original public.study_logs%rowtype;
  current_pet public.pet_progress%rowtype;
  lesson_body text := btrim(p_log->>'body');
  lesson_answer text := coalesce(p_log->>'answer', '');
  reflection_text text;
  earned integer := 0;
  awarded_id uuid;
  thought_count integer;
  levels_gained integer := 0;
  next_level integer;
  next_experience integer;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if log_id is null or lesson_body is null or char_length(lesson_body) not between 1 and 700
    or char_length(lesson_answer) > 700 then raise exception 'Invalid reflection'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261026));
  select * into original from public.study_logs where id = log_id for update;
  if found and original.user_id <> caller then raise exception 'Not permitted' using errcode = '42501'; end if;

  if original.id is null then
    -- A standalone reflection cannot invent study time or study points.
    insert into public.study_logs(id, user_id, subject, topic, body, saved)
    values(log_id, caller, p_log->>'subject', p_log->>'topic', lesson_body, true);
  end if;
  update public.study_logs set body = lesson_body, saved = true,
    feedback = coalesce(p_log->>'feedback', ''), reaction = coalesce(p_log->>'reaction', ''),
    question = coalesce(p_log->>'question', ''), answer = lesson_answer,
    response_source = coalesce(p_log->>'responseSource', 'manual'), updated_at = clock_timestamp()
    where id = log_id and user_id = caller;

  insert into public.pet_progress(user_id) values(caller) on conflict(user_id) do nothing;
  select * into current_pet from public.pet_progress where user_id = caller for update;
  insert into public.reflection_xp_awards(user_id, log_id) values(caller, log_id)
    on conflict do nothing returning reflection_xp_awards.log_id into awarded_id;
  if awarded_id is not null then
    reflection_text := lesson_body || E'\n' || lesson_answer;
    select count(*) into thought_count from regexp_split_to_table(reflection_text, E'[。！？\n]') as part where btrim(part) <> '';
    earned := least(35, 10
      + case when reflection_text ~ '(たとえば|例えば|例をあげ|具体例)' then 10 else 0 end
      + case when reflection_text ~ '(だから|なぜなら|理由|つまり|比べると|関係)' then 8 else 0 end
      + case when thought_count > 1 then 7 else 0 end);
  end if;
  next_level := current_pet.level;
  next_experience := current_pet.experience + earned;
  while next_experience >= 100 + greatest(0, next_level - 2) * 50 and next_level < 999 loop
    next_experience := next_experience - (100 + greatest(0, next_level - 2) * 50);
    next_level := next_level + 1;
    levels_gained := levels_gained + 1;
  end loop;
  update public.pet_progress set level = next_level, experience = next_experience, updated_at = clock_timestamp() where user_id = caller;
  return jsonb_build_object('level', next_level, 'experience', next_experience,
    'experienceGained', earned, 'levelsGained', levels_gained);
end;
$$;
revoke all on function public.save_lesson_reflection(jsonb) from public, anon;
grant execute on function public.save_lesson_reflection(jsonb) to authenticated;

commit;
