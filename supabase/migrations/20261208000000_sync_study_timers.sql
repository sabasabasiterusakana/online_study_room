begin;

alter table public.study_timers
  add column subject text check (subject in ('数学','英語','理科','国語','社会','その他')),
  add column topic text check (char_length(topic) <= 32),
  add column room_id uuid references public.rooms(id) on delete set null;

grant select on public.study_timers to authenticated;
create policy study_timers_owner_select on public.study_timers
  for select to authenticated using (user_id = (select auth.uid()));

-- Local test databases don't have a Postgres Changes publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'study_timers'
    ) then
    alter publication supabase_realtime add table public.study_timers;
  end if;
end;
$$;

create function public.study_timer_v2(
  p_action text, p_id uuid default null, p_version integer default null,
  p_mode text default null, p_subject text default null, p_topic text default null, p_room_id uuid default null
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
    insert into public.study_timers(user_id,id,mode,status,changed_at,subject,topic,room_id)
      values(caller,p_id,p_mode,'running',moment,p_subject,case when p_subject is not null then coalesce(nullif(p_topic,''),'今日の学び') end,
        case when p_room_id is not null and public.is_room_member(p_room_id) then p_room_id end)
      on conflict (user_id) do update set id=excluded.id, mode=excluded.mode, status='running',
        changed_at=excluded.changed_at, elapsed_ms=0, version=0,
        subject=excluded.subject, topic=excluded.topic, room_id=excluded.room_id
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
          values(timer.id,caller,coalesce(timer.subject,p_subject,'その他'),coalesce(timer.topic,p_topic,'今日の学び'),elapsed,(elapsed+30)/60,true,false,moment)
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
    'subject', timer.subject, 'topic', timer.topic, 'roomId', timer.room_id,
    'phaseAgeMs', greatest(0, floor(extract(epoch from (moment - timer.changed_at)) * 1000)::bigint)));
end;
$$;

revoke all on function public.study_timer_v2(text,uuid,integer,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.study_timer_v2(text,uuid,integer,text,text,text,uuid) to authenticated;

create or replace function public.study_timer(
  p_action text, p_id uuid default null, p_version integer default null,
  p_mode text default null, p_subject text default null, p_topic text default null
) returns jsonb
language sql security invoker set search_path = '' as $$
  select public.study_timer_v2(p_action,p_id,p_version,p_mode,p_subject,p_topic);
$$;

create view public.study_timer_room_progress as
select t.user_id, t.room_id, t.subject, t.topic,
  (t.status = 'running' and duration.seconds < 7200
    and (t.mode = 'free' or duration.seconds % 1800 < 1500)) as is_studying,
  case when t.mode = 'pomodoro'
    then (duration.seconds / 1800 * 1500 + least(duration.seconds % 1800, 1500)) / 60
    else duration.seconds / 60 end as elapsed_minutes
from public.study_timers t
cross join lateral (
  select (least(7200000, t.elapsed_ms + case when t.status = 'running'
    then greatest(0, floor(extract(epoch from (statement_timestamp() - t.changed_at)) * 1000)::bigint) else 0 end) / 1000)::integer as seconds
) duration
where t.status <> 'finished' and t.room_id is not null;

revoke all on public.study_timer_room_progress from public, anon, authenticated;

create or replace function public.get_room_presence(target_room_id uuid)
returns table (
  user_id uuid, nickname text, subject text, topic text, seat_id text,
  is_studying boolean, elapsed_minutes integer, share_study_details boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if not public.is_room_member(target_room_id) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  return query
  select rm.user_id, p.nickname,
    case when p.share_study_details then coalesce(t.subject, rm.subject) else 'その他' end,
    case when p.share_study_details then coalesce(t.topic, rm.topic) else '' end,
    rm.seat_id,
    coalesce(t.is_studying, false),
    case when p.share_study_details then coalesce(t.elapsed_minutes, 0) else 0 end,
    p.share_study_details
  from public.room_members rm join public.profiles p on p.user_id = rm.user_id and p.share_presence
  left join public.study_timer_room_progress t on t.user_id = rm.user_id and t.room_id = rm.room_id
  where rm.room_id = target_room_id and rm.updated_at >= now() - interval '2 minutes'
    and public.room_voice_unblocked(caller, rm.user_id)
  order by rm.updated_at desc;
end;
$$;

create or replace function public.update_room_presence(
  target_room_id uuid, requested_subject text, requested_topic text,
  requested_is_studying boolean, elapsed_minutes integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  previous_seat text;
begin
  if caller is null or not public.can_share_presence() then
    raise exception 'Presence sharing is disabled' using errcode = '42501';
  end if;
  if not public.is_room_member(target_room_id) then
    select m.seat_id into previous_seat from public.room_members m where m.room_id = target_room_id and m.user_id = caller;
    if not found then
      select a.seat_id into previous_seat from public.invite_room_admissions a where a.room_id = target_room_id and a.user_id = caller;
    end if;
    if previous_seat is null then raise exception 'Room membership required' using errcode = '42501'; end if;
    perform public.move_room_seat(target_room_id,previous_seat);
  end if;
  if requested_subject is null or requested_subject not in ('数学','英語','理科','国語','社会','その他')
    or requested_topic is null or char_length(requested_topic) > 32
    or requested_is_studying is null or elapsed_minutes is null or elapsed_minutes not between 0 and 999999 then
    raise exception 'Invalid study state' using errcode = '22023';
  end if;
  update public.room_members m set
    subject = case when p.share_study_details then requested_subject else 'その他' end,
    topic = case when p.share_study_details then requested_topic else '' end,
    is_studying = false,
    session_started_at = null,
    updated_at = now()
  from public.profiles p where m.room_id = target_room_id and m.user_id = caller and p.user_id = caller and p.share_presence;
  if not found then raise exception 'Room membership required' using errcode = '42501'; end if;
end;
$$;

create or replace function public.get_friend_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid:=auth.uid(); result jsonb;
begin
  if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select jsonb_build_object(
    'preferences',coalesce((select jsonb_build_object('presence',s.share_friend_presence,'competition',s.competition_enabled) from public.social_preferences s where s.user_id=caller),'{"presence":false,"competition":false}'::jsonb),
    'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'nickname',p.nickname,
      'inRoom',case when coalesce(s.share_friend_presence,false) and p.share_presence then exists(select 1 from public.room_members rm join public.rooms r on r.id=rm.room_id where rm.user_id=p.user_id and rm.updated_at>now()-interval '2 minutes' and r.active) else null end,
      'studying',case when coalesce(s.share_friend_presence,false) and p.share_presence then exists(
        select 1 from public.room_members rm
        join public.rooms r on r.id=rm.room_id and r.active
        join public.study_timer_room_progress t on t.user_id=rm.user_id and t.room_id=rm.room_id and t.is_studying
        where rm.user_id=p.user_id and rm.updated_at>now()-interval '2 minutes'
      ) else null end) order by p.nickname)
      from public.profiles p left join public.social_preferences s on s.user_id=p.user_id where public.are_unblocked_friends(caller,p.user_id)),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'nickname',p.nickname,'incoming',f.recipient=caller))
      from public.friend_connections f join public.profiles p on p.user_id=case when f.requester=caller then f.recipient else f.requester end
      where f.status='pending' and (f.requester=caller or f.recipient=caller)
      and not exists(select 1 from public.user_blocks ub where (ub.blocker_id=caller and ub.blocked_user_id=p.user_id) or (ub.blocker_id=p.user_id and ub.blocked_user_id=caller))),'[]'::jsonb),
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'nickname',p.nickname,'roomName',r.name,'expiresAt',i.expires_at))
      from public.friend_room_invitations i join public.profiles p on p.user_id=i.sender join public.rooms r on r.id=i.room_id
      where i.recipient=caller and i.expires_at>now() and r.active and r.invite_expires_at>now() and public.are_unblocked_friends(caller,i.sender)),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

commit;
