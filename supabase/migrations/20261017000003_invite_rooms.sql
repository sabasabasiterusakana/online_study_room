begin;

alter table public.rooms add column if not exists invite_expires_at timestamptz;
revoke insert, update, delete on public.rooms from authenticated;

create or replace function public.create_invite_room(requested_name text)
returns table (room_id uuid, invite_code text, room_name text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
  room_uuid uuid := gen_random_uuid();
  code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 24));
  expiry timestamptz := now() + interval '7 days';
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
  if requested_name is null or char_length(trim(requested_name)) not between 1 and 30 then raise exception 'Invalid room name'; end if;
  insert into public.rooms (id, owner_id, name, visibility, capacity, invite_code_digest, invite_expires_at)
  values (room_uuid, current_user_id, trim(requested_name), 'invite', 4, md5(code), expiry);
  return query select room_uuid, code, trim(requested_name), expiry;
end;
$$;

create or replace function public.join_invite_room(requested_code text, requested_seat text)
returns table (room_id uuid, room_name text, capacity integer)
language plpgsql security definer set search_path = '' as $$
declare
  target public.rooms%rowtype;
  current_user_id uuid := (select auth.uid());
  current_nickname text;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
  if requested_code is null or char_length(trim(requested_code)) <> 24 then raise exception 'Invalid invite code'; end if;
  if requested_seat is null or char_length(requested_seat) not between 1 and 20 then raise exception 'Invalid seat'; end if;
  select * into target from public.rooms
  where visibility = 'invite' and active and invite_expires_at > now()
    and invite_code_digest = md5(upper(trim(requested_code)))
  for update;
  if not found then raise exception 'Invite code is invalid or expired'; end if;

  delete from public.room_members
  where room_members.room_id = target.id and room_members.user_id <> current_user_id and room_members.updated_at < now() - interval '2 minutes';

  if exists (select 1 from public.room_members where room_members.room_id = target.id and room_members.user_id = current_user_id) then
    update public.room_members set seat_id = requested_seat, updated_at = now()
    where room_members.room_id = target.id and room_members.user_id = current_user_id;
  else
    if exists (select 1 from public.room_members where room_members.room_id = target.id and room_members.seat_id = requested_seat) then raise exception 'Seat is occupied'; end if;
    if (select count(*) from public.room_members where room_members.room_id = target.id) >= target.capacity then raise exception 'Room is full'; end if;
    select nickname into current_nickname from public.profiles where user_id = current_user_id;
    insert into public.room_members (room_id, user_id, nickname, seat_id)
    values (target.id, current_user_id, coalesce(current_nickname, 'まなび手'), requested_seat);
  end if;
  return query select target.id, target.name, target.capacity;
end;
$$;

create or replace function public.move_room_seat(target_room_id uuid, requested_seat text)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.rooms%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if requested_seat is null or char_length(requested_seat) not between 1 and 20 then raise exception 'Invalid seat'; end if;
  select * into target from public.rooms where id = target_room_id and active for update;
  if not found then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;
  if exists (select 1 from public.room_members where room_id = target_room_id and seat_id = requested_seat and user_id <> (select auth.uid())) then raise exception 'Seat is occupied'; end if;
  update public.room_members set seat_id = requested_seat, updated_at = now()
  where room_id = target_room_id and user_id = (select auth.uid());
end;
$$;

create or replace function public.update_room_presence(
  target_room_id uuid, requested_subject text, requested_topic text,
  requested_is_studying boolean, elapsed_minutes integer
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
  current_share_details boolean;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.rooms where id = target_room_id and active) then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;
  if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
  if requested_subject is null or requested_subject not in ('数学', '英語', '理科', '国語', '社会', 'その他') then raise exception 'Invalid subject'; end if;
  if requested_topic is null or char_length(requested_topic) > 32 then raise exception 'Invalid topic'; end if;
  if requested_is_studying is null or elapsed_minutes is null or elapsed_minutes < 0 or elapsed_minutes > 999999 then raise exception 'Invalid study state'; end if;
  select share_study_details into current_share_details from public.profiles where user_id = current_user_id;
  update public.room_members set
    subject = case when current_share_details then requested_subject else 'その他' end,
    topic = case when current_share_details then requested_topic else '' end,
    is_studying = requested_is_studying,
    session_started_at = case when requested_is_studying then now() - make_interval(mins => elapsed_minutes) else null end,
    updated_at = now()
  where room_id = target_room_id and user_id = current_user_id;
end;
$$;

create or replace function public.get_room_presence(target_room_id uuid)
returns table (
  user_id uuid, nickname text, subject text, topic text, seat_id text,
  is_studying boolean, elapsed_minutes integer, share_study_details boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.rooms where id = target_room_id and active) then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;
  return query
  select rm.user_id, p.nickname,
    case when p.share_study_details then rm.subject else 'その他' end,
    case when p.share_study_details then rm.topic else '' end,
    rm.seat_id, rm.is_studying,
    case when rm.is_studying and rm.session_started_at is not null
      then least(999999, greatest(0, floor(extract(epoch from (now() - rm.session_started_at)) / 60)::integer)) else 0 end,
    p.share_study_details
  from public.room_members rm join public.profiles p on p.user_id = rm.user_id
  where rm.room_id = target_room_id and rm.updated_at >= now() - interval '2 minutes'
    and not exists (select 1 from public.user_blocks b where
      (b.blocker_id = (select auth.uid()) and b.blocked_user_id = rm.user_id)
      or (b.blocker_id = rm.user_id and b.blocked_user_id = (select auth.uid())))
  order by rm.updated_at desc;
end;
$$;

create or replace function public.get_room_seats(target_room_id uuid)
returns table (seat_id text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;
  return query select rm.seat_id from public.room_members rm
    where rm.room_id = target_room_id and rm.user_id <> (select auth.uid())
      and rm.updated_at >= now() - interval '2 minutes';
end;
$$;

create or replace function public.can_access_room_presence_topic(requested_topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare target_room_id uuid;
begin
  if requested_topic !~* '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  target_room_id := substring(requested_topic from 6)::uuid;
  return public.is_room_member(target_room_id);
exception when invalid_text_representation then return false;
end;
$$;

create or replace function public.block_room_member(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if target_user_id is null or target_user_id = current_user_id then raise exception 'Invalid user'; end if;
  if not exists (
    select 1 from public.room_members a
    join public.room_members b on b.room_id = a.room_id
    join public.rooms r on r.id = a.room_id
    where a.user_id = current_user_id and b.user_id = target_user_id
      and r.active and a.updated_at >= now() - interval '2 minutes'
      and b.updated_at >= now() - interval '2 minutes'
  ) then raise exception 'Room membership required'; end if;
  insert into public.user_blocks (blocker_id, blocked_user_id)
  values (current_user_id, target_user_id) on conflict do nothing;
end;
$$;

create or replace function public.submit_room_report(target_user_id uuid, target_room_id uuid, report_category text, report_details text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := (select auth.uid()); report_id uuid;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if target_user_id is null or target_user_id = current_user_id then raise exception 'Invalid user'; end if;
  if report_category not in ('harassment', 'inappropriate_name', 'privacy', 'other') then raise exception 'Invalid category'; end if;
  if char_length(coalesce(report_details, '')) > 500 then raise exception 'Details too long'; end if;
  if not exists (
    select 1 from public.room_members a
    join public.room_members b on b.room_id = a.room_id
    join public.rooms r on r.id = a.room_id
    where a.room_id = target_room_id and a.user_id = current_user_id
      and b.user_id = target_user_id and r.active
      and a.updated_at >= now() - interval '2 minutes'
      and b.updated_at >= now() - interval '2 minutes'
  ) then raise exception 'Room membership required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(current_user_id::text, 0));
  if (select count(*) from public.room_reports where reporter_id = current_user_id and created_at > now() - interval '1 hour') >= 10 then raise exception 'Report limit reached'; end if;
  insert into public.room_reports (reporter_id, reported_user_id, room_id, category, details)
  values (current_user_id, target_user_id, target_room_id, report_category, coalesce(report_details, '')) returning id into report_id;
  return report_id;
end;
$$;

revoke all on function public.create_invite_room(text), public.join_invite_room(text, text), public.move_room_seat(uuid, text), public.update_room_presence(uuid, text, text, boolean, integer), public.get_room_presence(uuid), public.get_room_seats(uuid), public.can_access_room_presence_topic(text) from public, anon;
revoke all on function public.block_room_member(uuid), public.submit_room_report(uuid, uuid, text, text) from public, anon;
grant execute on function public.create_invite_room(text), public.join_invite_room(text, text), public.move_room_seat(uuid, text), public.update_room_presence(uuid, text, text, boolean, integer), public.get_room_presence(uuid), public.get_room_seats(uuid) to authenticated;
grant execute on function public.can_access_room_presence_topic(text) to authenticated;
grant execute on function public.block_room_member(uuid), public.submit_room_report(uuid, uuid, text, text) to authenticated;

drop policy if exists "Room members can read public room presence" on realtime.messages;
drop policy if exists "Signed-in learners can read public room presence" on realtime.messages;
drop policy if exists "Joined learners can publish public room presence" on realtime.messages;
create policy "Room members can read room presence"
on realtime.messages for select to authenticated
using (extension = 'presence' and public.can_access_room_presence_topic(realtime.topic()));
create policy "Room members can publish room presence"
on realtime.messages for insert to authenticated
with check (extension = 'presence' and public.can_access_room_presence_topic(realtime.topic()));

commit;
