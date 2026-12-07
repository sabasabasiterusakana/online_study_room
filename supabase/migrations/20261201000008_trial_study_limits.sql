begin;

create function public.save_pet_species(p_species text)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_species is null or p_species not in ('sprout','cloud','ember') then
    raise exception 'Invalid pet species' using errcode = '22023';
  end if;
  insert into public.pet_progress(user_id,pet_species) values(caller,p_species)
    on conflict(user_id) do update set pet_species = excluded.pet_species, updated_at = clock_timestamp();
end;
$$;
revoke all on function public.save_pet_species(text) from public, anon, authenticated;
grant execute on function public.save_pet_species(text) to authenticated;

alter table public.reflection_xp_awards add column standalone boolean not null default false;
create index reflection_xp_awards_standalone_day on public.reflection_xp_awards(user_id,earned_at) where standalone;

-- Use the ECMAScript whitespace and line-terminator set used by String.trim().
create function public.trim_reflection_text(value text) returns text
language sql immutable set search_path = '' as $$
  select btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$$;
revoke all on function public.trim_reflection_text(text) from public, anon, authenticated;

create or replace function public.reflection_review_fingerprint(p_log jsonb) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(jsonb_build_array(
    p_log->>'subject', public.trim_reflection_text(p_log->>'topic'), public.trim_reflection_text(p_log->>'body'),
    public.trim_reflection_text(coalesce(p_log->>'question','')), public.trim_reflection_text(coalesce(p_log->>'answer',''))
  )::text, 'UTF8'));
$$;

create or replace function public.save_reflection_content_v1(p_log jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as $$
  declare
    caller uuid := auth.uid();
    log_id uuid := (p_log->>'id')::uuid;
    original public.study_logs%rowtype;
    current_pet public.pet_progress%rowtype;
    lesson_body text := btrim(p_log->>'body');
    lesson_answer text := coalesce(p_log->>'answer', '');
    earned integer := 0;
    awarded_id uuid;
    levels_gained integer := 0;
    day_start timestamptz;
    standalone boolean;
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
      response_source = coalesce(p_log->>'responseSource', 'manual'),
      assessment = case when p_log->>'responseSource' = 'openai' then nullif(p_log->'assessment', 'null'::jsonb) else null end,
      updated_at = clock_timestamp()
      where id = log_id and user_id = caller;

    insert into public.pet_progress(user_id) values(caller) on conflict(user_id) do nothing;
    select * into current_pet from public.pet_progress where user_id = caller for update;
    standalone := not coalesce(original.server_timed, false);
    day_start := date_trunc('day', clock_timestamp() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
    insert into public.reflection_xp_awards(user_id, log_id, standalone) values(caller, log_id, standalone)
      on conflict do nothing returning reflection_xp_awards.log_id into awarded_id;
    if awarded_id is not null and (not standalone or (
      select count(*) from public.reflection_xp_awards a
      where a.user_id = caller and a.standalone and a.earned_at >= day_start
    ) < 3) then
      earned := 10;
      if p_log->>'responseSource' = 'openai'
        and public.valid_reflection_assessment(p_log->'assessment')
        and p_log->'assessment'->>'accuracy' = 'supported' then
        earned := earned + 15 + case p_log->'assessment'->>'specificity'
          when 'concrete' then 10 when 'partial' then 5 else 0 end;
      end if;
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
      'experienceGained', earned, 'levelsGained', levels_gained,
      'dailyXpLimitReached', awarded_id is not null and standalone and earned = 0);
  end;
  $$;

create function public.reserve_trial_reflection_call(p_user uuid, p_request_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := p_user;
  day_start timestamptz := date_trunc('day', clock_timestamp() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
  month_start timestamptz := date_trunc('month', clock_timestamp() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
begin
  if caller is null or p_request_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- Serialize reservations across server instances, including duplicate requests.
  perform pg_advisory_xact_lock(20261026, 1);
  delete from public.reflection_api_usage where created_at < clock_timestamp() - interval '90 days';
  if exists(select 1 from public.reflection_api_usage where request_id = p_request_id) then return 'duplicate'; end if;
  if (select count(*) from public.reflection_api_usage where created_at >= month_start) >= 1250 then return 'monthly_limit'; end if;
  if (select count(*) from public.reflection_api_usage where user_id = caller and created_at >= day_start) >= 4 then return 'daily_limit'; end if;
  insert into public.reflection_api_usage(request_id, user_id) values (p_request_id, caller);
  -- Each attempt reserves USD 0.002; failures are not refunded. 1250 = USD 2.50.
  return 'allowed';
end;
$$;
revoke all on function public.reserve_reflection_call(uuid), public.reserve_trial_reflection_call(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_trial_reflection_call(uuid,uuid) to service_role;

create or replace function public.study_timer(
  p_action text, p_id uuid default null, p_version integer default null,
  p_mode text default null, p_subject text default null, p_topic text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  timer public.study_timers%rowtype;
  entry public.study_logs%rowtype;
  moment timestamptz;
  elapsed integer;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('status', 'start', 'resume', 'pause', 'break', 'finish')
    then raise exception 'Invalid timer action' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261206));
  moment := clock_timestamp();
  select * into timer from public.study_timers where user_id = caller;

  if p_action = 'finish' then
    select * into entry from public.study_logs where id = p_id and user_id = caller and server_timed;
    if found then return jsonb_build_object('log', to_jsonb(entry)); end if;
    if timer.id = p_id and timer.status = 'finished' then return jsonb_build_object('log', null); end if;
  end if;

  if p_action = 'start' and (timer.id is null or timer.status = 'finished') then
    if p_id is null or p_mode is null or p_mode not in ('free', 'pomodoro')
      or exists(select 1 from public.study_logs where id = p_id)
      or timer.id = p_id then
      raise exception 'Invalid timer start' using errcode = '22023';
    end if;
    insert into public.study_timers(user_id,id,mode,status,changed_at)
      values(caller,p_id,p_mode,'running',moment)
      on conflict (user_id) do update set id=excluded.id, mode=excluded.mode, status='running',
        changed_at=excluded.changed_at, elapsed_ms=0, version=0
      returning * into timer;
  elsif p_action not in ('status', 'start') and timer.id = p_id
      and timer.status <> 'finished' and timer.version = p_version then
    if timer.status = 'running' then
      timer.elapsed_ms := least(7200000, timer.elapsed_ms + greatest(0, floor(extract(epoch from (moment - timer.changed_at)) * 1000)::bigint));
    end if;
    if p_action = 'finish' then
      elapsed := least(7200000, timer.elapsed_ms) / 1000;
      if timer.mode = 'pomodoro' then elapsed := elapsed / 1800 * 1500 + least(elapsed % 1800, 1500); end if;
      if elapsed >= 60 then
        insert into public.study_logs(id,user_id,subject,topic,study_seconds,minutes,server_timed,reward_points_awarded,created_at)
          values(timer.id,caller,p_subject,coalesce(p_topic,''),elapsed,(elapsed+30)/60,true,false,moment)
          returning * into entry;
        perform public.award_study_points(timer.id);
        entry.reward_points_awarded := true;
      end if;
      update public.study_timers set status = 'finished', changed_at = moment where user_id = caller;
      return jsonb_build_object('log', case when entry.id is not null then to_jsonb(entry) end);
    end if;
    if p_action = 'break' and (timer.mode <> 'free' or timer.status <> 'running') then
      raise exception 'Break unavailable' using errcode = '22023';
    end if;
    update public.study_timers set status = case p_action when 'resume' then 'running' when 'break' then 'break' else 'paused' end,
      elapsed_ms = timer.elapsed_ms, changed_at = moment, version = timer.version + 1 where user_id = caller
      returning * into timer;
  end if;

  if timer.id is null or timer.status = 'finished' then return jsonb_build_object('timer', null); end if;
  return jsonb_build_object('timer', jsonb_build_object('id', timer.id, 'mode', timer.mode,
    'status', timer.status, 'version', timer.version, 'elapsedMs', timer.elapsed_ms,
    'phaseAgeMs', greatest(0, floor(extract(epoch from (moment - timer.changed_at)) * 1000)::bigint)));
end;
$$;

commit;
