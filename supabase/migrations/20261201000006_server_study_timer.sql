begin;

create table public.study_timers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null,
  mode text not null check (mode in ('free', 'pomodoro')),
  status text not null check (status in ('running', 'paused', 'break', 'finished')),
  elapsed_ms bigint not null default 0,
  changed_at timestamptz not null,
  version integer not null default 0
);
alter table public.study_timers enable row level security;
revoke all on public.study_timers from public, anon, authenticated;

create function public.study_timer(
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
      timer.elapsed_ms := least(86400000, timer.elapsed_ms + greatest(0, floor(extract(epoch from (moment - timer.changed_at)) * 1000)::bigint));
    end if;
    if p_action = 'finish' then
      elapsed := timer.elapsed_ms / 1000;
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
revoke all on function public.study_timer(text,uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.study_timer(text,uuid,integer,text,text,text) to authenticated;

create or replace function public.get_friend_competition() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid:=auth.uid(); start_at timestamptz:=date_trunc('week',now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'; result jsonb;
begin
  if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not exists(select 1 from public.social_preferences where user_id=caller and competition_enabled) then return jsonb_build_object('weekStart',start_at,'entries','[]'::jsonb); end if;
  with eligible as (
    select p.user_id,p.nickname from public.profiles p join public.social_preferences s on s.user_id=p.user_id
    where s.competition_enabled and (p.user_id=caller or public.are_unblocked_friends(caller,p.user_id))
  ), metrics as (
    select e.user_id,e.nickname,
      coalesce((select sum(sl.study_seconds) from public.study_logs sl where sl.user_id=e.user_id and sl.server_timed and sl.created_at>=start_at and sl.created_at<start_at+interval '7 days'),0) as seconds,
      coalesce((select sum(a.content_xp+a.time_xp) from public.reflection_xp_awards a where a.user_id=e.user_id and a.earned_at>=start_at and a.earned_at<start_at+interval '7 days'),0) as xp,
      coalesce(pp.experience,0)+(select coalesce(sum(100+greatest(0,n-2)*50),0) from generate_series(1,coalesce(pp.level,1)-1) n) as total_xp
    from eligible e left join public.pet_progress pp on pp.user_id=e.user_id
  ), rates as (
    select *,round(xp*100.0/greatest(100,total_xp-xp),1) as growth_rate from metrics
  ) select jsonb_build_object('weekStart',start_at,'entries',coalesce(jsonb_agg(jsonb_build_object(
    'id',user_id,'nickname',nickname,'minutes',floor(seconds/60.0),'experience',xp,'growthRate',growth_rate,
    'timeRank',rank_time,'growthRank',rank_growth) order by rank_time,nickname),'[]'::jsonb)) into result
    from (select *,rank() over(order by floor(seconds/60.0) desc) as rank_time,rank() over(order by growth_rate desc) as rank_growth from rates) ranked;
  return result;
end;
$$;

commit;
