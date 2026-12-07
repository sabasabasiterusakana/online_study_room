begin;

create table public.room_suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  suspended_until timestamptz not null
);
alter table public.room_suspensions enable row level security;
revoke all on public.room_suspensions from public, anon, authenticated;

-- Keep authorization separate from the freshness window used for live listings.
create table public.invite_room_admissions (
  room_id uuid references public.rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  seat_id text not null,
  primary key (room_id, user_id)
);
create index invite_room_admissions_user on public.invite_room_admissions(user_id);
alter table public.invite_room_admissions enable row level security;
revoke all on public.invite_room_admissions from public, anon, authenticated;

create function public.valid_room_seat(p_capacity integer, p_seat text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case when p_capacity = 4 then p_seat in ('席 A1', '席 A2', '席 B1', '席 B2')
    when p_capacity in (8, 12, 16, 24) then p_seat in (
      select 'S' || lpad(n::text, 2, '0') from generate_series(1, p_capacity) n
    ) else false end, false);
$$;

create function public.guard_room_seat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target public.rooms%rowtype;
begin
  select * into strict target from public.rooms where id = new.room_id;
  if not public.valid_room_seat(target.capacity, new.seat_id) then
    raise exception 'Invalid seat' using errcode = '22023';
  end if;
  if exists (select 1 from public.room_suspensions where user_id = new.user_id and suspended_until > now()) then
    raise exception 'Room access suspended' using errcode = '42501';
  end if;
  if target.visibility = 'invite' then
    if target.invite_expires_at is null or target.invite_expires_at <= now() then
      raise exception 'Invite room expired' using errcode = '42501';
    end if;
    insert into public.invite_room_admissions(room_id, user_id, seat_id)
      values(new.room_id,new.user_id,new.seat_id)
      on conflict (room_id,user_id) do update set seat_id = excluded.seat_id;
  end if;
  return new;
end;
$$;

-- Invalid legacy seat names must disappear before the new guard takes effect.
delete from public.room_members m using public.rooms r
where m.room_id = r.id and not public.valid_room_seat(r.capacity,m.seat_id);
insert into public.invite_room_admissions(room_id,user_id,seat_id)
select m.room_id,m.user_id,m.seat_id from public.room_members m
join public.rooms r on r.id = m.room_id and r.visibility = 'invite' and r.active and r.invite_expires_at > now();
create trigger guard_room_seat before insert or update of seat_id on public.room_members
for each row execute function public.guard_room_seat();

create or replace function public.is_room_member(target_room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    join public.rooms r on r.id = m.room_id and r.active
    join public.profiles p on p.user_id = m.user_id and p.share_presence
    where m.room_id = target_room_id and m.user_id = auth.uid() and m.updated_at >= now() - interval '2 minutes'
      and (r.visibility = 'public' or r.invite_expires_at > now())
      and not exists (select 1 from public.room_suspensions s where s.user_id = m.user_id and s.suspended_until > now())
  );
$$;

-- Chat shares this predicate with voice. Public presence uses is_room_member.
create or replace function public.room_voice_allowed(p_room uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    join public.rooms r on r.id = m.room_id and r.active and r.visibility = 'invite' and r.invite_expires_at > now()
    join public.profiles p on p.user_id = m.user_id and p.share_presence
    where m.room_id = p_room and m.user_id = p_user and m.updated_at >= now() - interval '2 minutes'
      and not exists (select 1 from public.room_suspensions s where s.user_id = m.user_id and s.suspended_until > now())
  );
$$;

create or replace function public.move_room_seat(target_room_id uuid, requested_seat text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  target public.rooms%rowtype;
begin
  if caller is null or not public.can_share_presence() then
    raise exception 'Presence sharing is disabled' using errcode = '42501';
  end if;
  select * into target from public.rooms where id = target_room_id and active for update;
  if not found or (target.visibility = 'invite' and coalesce(target.invite_expires_at <= now(), true)) then
    raise exception 'Room unavailable' using errcode = '42501';
  end if;
  if not public.valid_room_seat(target.capacity,requested_seat) then raise exception 'Invalid seat' using errcode = '22023'; end if;
  if not exists (select 1 from public.room_members where room_id = target.id and user_id = caller)
    and not exists (select 1 from public.invite_room_admissions where room_id = target.id and user_id = caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  delete from public.room_members where room_id = target.id and user_id <> caller and updated_at < now() - interval '2 minutes';
  if exists (select 1 from public.room_members where room_id = target.id and seat_id = requested_seat and user_id <> caller) then
    raise exception 'Seat is occupied';
  end if;
  insert into public.room_members(room_id,user_id,nickname,seat_id)
  select target.id,caller,p.nickname,requested_seat from public.profiles p where p.user_id = caller and p.share_presence
  on conflict (room_id,user_id) do update set seat_id = excluded.seat_id, updated_at = now();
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
    is_studying = requested_is_studying,
    session_started_at = case when requested_is_studying then now() - make_interval(mins => elapsed_minutes) else null end,
    updated_at = now()
  from public.profiles p where m.room_id = target_room_id and m.user_id = caller and p.user_id = caller and p.share_presence;
  if not found then raise exception 'Room membership required' using errcode = '42501'; end if;
end;
$$;

create or replace function public.leave_room(target_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.room_members where room_id = target_room_id and user_id = auth.uid();
  delete from public.invite_room_admissions where room_id = target_room_id and user_id = auth.uid();
end;
$$;

create or replace function public.clear_private_room_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.room_voice_sessions where user_id = new.user_id;
  delete from public.room_members where user_id = new.user_id;
  delete from public.invite_room_admissions where user_id = new.user_id;
  return new;
end;
$$;

alter table public.room_reports
  alter column reporter_id drop not null,
  alter column reported_user_id drop not null,
  alter column room_id drop not null,
  drop constraint room_reports_reporter_id_fkey,
  drop constraint room_reports_reported_user_id_fkey,
  drop constraint room_reports_room_id_fkey,
  add foreign key (reporter_id) references auth.users(id) on delete set null,
  add foreign key (reported_user_id) references auth.users(id) on delete set null,
  add foreign key (room_id) references public.rooms(id) on delete set null;

create function public.suspend_reported_room_user(p_report uuid, p_suspend boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  select reported_user_id into target from public.room_reports where id = p_report;
  if target is null or p_suspend is null then raise exception 'Report subject unavailable' using errcode = '22023'; end if;
  if p_suspend then
    insert into public.room_suspensions(user_id,suspended_until) values(target,now()+interval '24 hours')
      on conflict(user_id) do update set suspended_until = excluded.suspended_until;
    delete from public.room_voice_sessions where user_id = target;
    delete from public.room_members where user_id = target;
    delete from public.invite_room_admissions where user_id = target;
  else
    delete from public.room_suspensions where user_id = target;
  end if;
end;
$$;

revoke all on function public.valid_room_seat(integer,text), public.guard_room_seat(),
  public.suspend_reported_room_user(uuid,boolean) from public, anon, authenticated;
grant execute on function public.suspend_reported_room_user(uuid,boolean) to service_role;
grant select on public.room_suspensions to service_role;

create or replace function public.request_room_friend(p_room uuid, p_target uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null or p_target is null or caller = p_target then raise exception 'Room member unavailable' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261119));
  if not exists (
    select 1 from public.rooms r
    join public.room_members a on a.room_id = r.id and a.user_id = caller
    join public.room_members b on b.room_id = r.id and b.user_id = p_target
    join public.profiles pa on pa.user_id = caller and pa.share_presence
    join public.profiles pb on pb.user_id = p_target and pb.share_presence
    where r.id = p_room and r.active and r.visibility = 'invite' and r.invite_expires_at > now() and a.updated_at >= now() - interval '2 minutes'
      and b.updated_at >= now() - interval '2 minutes'
  ) or exists (
    select 1 from public.user_blocks b where
      (b.blocker_id = caller and b.blocked_user_id = p_target)
      or (b.blocker_id = p_target and b.blocked_user_id = caller)
  ) then raise exception 'Room member unavailable' using errcode = '42501'; end if;

  delete from public.friend_connections where status = 'declined' and updated_at < now() - interval '1 day'
    and ((requester = caller and recipient = p_target) or (requester = p_target and recipient = caller));
  if exists (select 1 from public.friend_connections where
    (requester = caller and recipient = p_target) or (requester = p_target and recipient = caller)) then
    return 'existing';
  end if;
  if (select count(*) from public.friend_connections where requester = caller and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Request limit';
  end if;
  insert into public.friend_connections(requester, recipient) values (caller, p_target) on conflict do nothing;
  if found then return 'requested'; end if;
  return 'existing';
end;
$$;

commit;
