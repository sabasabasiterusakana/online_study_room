begin;

create table public.social_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  share_friend_presence boolean not null default false,
  competition_enabled boolean not null default false
);
create table public.friend_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  digest text not null unique,
  expires_at timestamptz not null,
  issued_at timestamptz not null default now()
);
create table public.friend_connections (
  requester uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(requester,recipient), check(requester <> recipient)
);
create unique index friend_pair_idx on public.friend_connections(least(requester,recipient), greatest(requester,recipient));
create index friend_recipient_idx on public.friend_connections(recipient,status);
create table public.friend_room_invitations (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(sender,recipient,room_id), check(sender <> recipient)
);
alter table public.social_preferences enable row level security;
alter table public.friend_codes enable row level security;
alter table public.friend_connections enable row level security;
alter table public.friend_room_invitations enable row level security;
revoke all on public.social_preferences, public.friend_codes, public.friend_connections, public.friend_room_invitations from anon, authenticated;

-- Helpers are internal: no arbitrary-user relationship/presence probing.
create function public.are_unblocked_friends(a uuid,b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.friend_connections f where f.status='accepted'
    and ((f.requester=a and f.recipient=b) or (f.requester=b and f.recipient=a)))
    and not exists(select 1 from public.user_blocks ub where
      (ub.blocker_id=a and ub.blocked_user_id=b) or (ub.blocker_id=b and ub.blocked_user_id=a));
$$;
revoke all on function public.are_unblocked_friends(uuid,uuid) from public,anon,authenticated;

create function public.friend_action(p_action text, p_target uuid default null, p_code text default null,
  p_room uuid default null, p_presence boolean default null, p_competition boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); target_id uuid; new_code text; expiry timestamptz; target_room public.rooms%rowtype;
begin
  if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text,20261119));
  if p_action='preferences' then
    if p_presence is null or p_competition is null then raise exception 'Invalid preferences'; end if;
    insert into public.social_preferences(user_id,share_friend_presence,competition_enabled)
      values(caller,p_presence,p_competition) on conflict(user_id) do update set
      share_friend_presence=excluded.share_friend_presence, competition_enabled=excluded.competition_enabled;
  elsif p_action='code' then
    if exists(select 1 from public.friend_codes where user_id=caller and issued_at>now()-interval '1 minute') then raise exception 'Please wait'; end if;
    new_code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,24));
    expiry := now()+interval '7 days';
    insert into public.friend_codes(user_id,digest,expires_at) values(caller,md5(new_code),expiry)
      on conflict(user_id) do update set digest=excluded.digest,expires_at=excluded.expires_at,issued_at=now();
    return jsonb_build_object('code',new_code,'expiresAt',expiry);
  elsif p_action='request' then
    if p_code is null or upper(trim(p_code)) !~ '^[0-9A-F]{24}$' then raise exception 'Invalid friend code'; end if;
    select user_id into target_id from public.friend_codes where digest=md5(upper(trim(p_code))) and expires_at>now();
    if target_id is null or target_id=caller then raise exception 'Invalid friend code'; end if;
    if exists(select 1 from public.user_blocks where (blocker_id=caller and blocked_user_id=target_id) or (blocker_id=target_id and blocked_user_id=caller)) then raise exception 'Friend unavailable'; end if;
    delete from public.friend_connections where status='declined' and updated_at<now()-interval '1 day' and ((requester=caller and recipient=target_id) or (requester=target_id and recipient=caller));
    if exists(select 1 from public.friend_connections where (requester=caller and recipient=target_id) or (requester=target_id and recipient=caller)) then raise exception 'Request already exists'; end if;
    if (select count(*) from public.friend_connections where requester=caller and created_at>now()-interval '1 day')>=20 then raise exception 'Request limit'; end if;
    insert into public.friend_connections(requester,recipient) values(caller,target_id);
  elsif p_action='accept' then
    if exists(select 1 from public.user_blocks where (blocker_id=caller and blocked_user_id=p_target) or (blocker_id=p_target and blocked_user_id=caller)) then raise exception 'Friend unavailable'; end if;
    update public.friend_connections set status='accepted',updated_at=now() where requester=p_target and recipient=caller and status='pending';
    if not found then raise exception 'Request unavailable'; end if;
  elsif p_action in ('decline','remove','block') then
    if not exists(select 1 from public.friend_connections where (requester=caller and recipient=p_target) or (requester=p_target and recipient=caller)) then raise exception 'Friend unavailable'; end if;
    if p_action='block' then insert into public.user_blocks(blocker_id,blocked_user_id) values(caller,p_target) on conflict do nothing; end if;
    update public.friend_connections set status='declined',updated_at=now() where
      (requester=caller and recipient=p_target) or (requester=p_target and recipient=caller);
    delete from public.friend_room_invitations where (sender=caller and recipient=p_target) or (sender=p_target and recipient=caller);
  elsif p_action='invite' then
    if not public.are_unblocked_friends(caller,p_target) then raise exception 'Friend unavailable'; end if;
    if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
    select * into target_room from public.rooms where id=p_room and active and visibility='invite' and invite_expires_at>now() and (owner_id=caller or public.is_room_member(id));
    if not found then raise exception 'Room unavailable'; end if;
    if (select count(*) from public.friend_room_invitations where sender=caller and created_at>now()-interval '1 day')>=20 then raise exception 'Invitation limit'; end if;
    insert into public.friend_room_invitations(sender,recipient,room_id,expires_at)
      values(caller,p_target,p_room,least(target_room.invite_expires_at,now()+interval '1 day'))
      on conflict(sender,recipient,room_id) do update set expires_at=excluded.expires_at;
  elsif p_action='dismiss' then
    delete from public.friend_room_invitations where id=p_target and recipient=caller;
  else raise exception 'Invalid action'; end if;
  return '{}'::jsonb;
end;
$$;

create function public.get_friend_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid:=auth.uid(); result jsonb;
begin
  if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select jsonb_build_object(
    'preferences',coalesce((select jsonb_build_object('presence',s.share_friend_presence,'competition',s.competition_enabled) from public.social_preferences s where s.user_id=caller),'{"presence":false,"competition":false}'::jsonb),
    'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'nickname',p.nickname,
      'inRoom',case when coalesce(s.share_friend_presence,false) and p.share_presence then exists(select 1 from public.room_members rm join public.rooms r on r.id=rm.room_id where rm.user_id=p.user_id and rm.updated_at>now()-interval '2 minutes' and r.active) else null end,
      'studying',case when coalesce(s.share_friend_presence,false) and p.share_presence then exists(select 1 from public.room_members rm join public.rooms r on r.id=rm.room_id where rm.user_id=p.user_id and rm.updated_at>now()-interval '2 minutes' and rm.is_studying and r.active) else null end) order by p.nickname)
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

create function public.join_friend_room(p_invitation uuid,p_seat text) returns table(room_id uuid,room_name text,capacity integer)
language plpgsql security definer set search_path = '' as $$
declare caller uuid:=auth.uid(); invitation public.friend_room_invitations%rowtype; target public.rooms%rowtype; nickname_value text;
begin
  if caller is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
  if p_seat is null or p_seat not in ('席 A1','席 A2','席 B1','席 B2') then raise exception 'Invalid seat'; end if;
  select * into invitation from public.friend_room_invitations where id=p_invitation and recipient=caller and expires_at>now();
  if not found or not public.are_unblocked_friends(caller,invitation.sender) then raise exception 'Invitation unavailable'; end if;
  select * into target from public.rooms where id=invitation.room_id and active and invite_expires_at>now() for update;
  if not found then raise exception 'Room unavailable'; end if;
  delete from public.room_members rm where rm.room_id=target.id and rm.user_id<>caller and rm.updated_at<now()-interval '2 minutes';
  if exists(select 1 from public.room_members rm where rm.room_id=target.id and rm.user_id<>caller and rm.seat_id=p_seat) then raise exception 'Seat is occupied'; end if;
  if not exists(select 1 from public.room_members rm where rm.room_id=target.id and rm.user_id=caller) and (select count(*) from public.room_members rm where rm.room_id=target.id)>=target.capacity then raise exception 'Room is full'; end if;
  select p.nickname into nickname_value from public.profiles p where p.user_id=caller;
  insert into public.room_members(room_id,user_id,nickname,seat_id) values(target.id,caller,coalesce(nickname_value,'まなび手'),p_seat)
    on conflict on constraint room_members_pkey do update set seat_id=excluded.seat_id,updated_at=now();
  -- Invitation remains until expiry so returning to the room works after a disconnect.
  return query select target.id,target.name,target.capacity;
end;
$$;

create function public.get_friend_competition() returns jsonb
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
      coalesce((select sum(sl.study_seconds) from public.study_logs sl where sl.user_id=e.user_id and sl.created_at>=start_at and sl.created_at<start_at+interval '7 days'),0) as seconds,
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
revoke all on function public.friend_action(text,uuid,text,uuid,boolean,boolean),public.get_friend_dashboard(),public.join_friend_room(uuid,text),public.get_friend_competition() from public,anon;
grant execute on function public.friend_action(text,uuid,text,uuid,boolean,boolean),public.get_friend_dashboard(),public.join_friend_room(uuid,text),public.get_friend_competition() to authenticated;
notify pgrst,'reload schema';
commit;
