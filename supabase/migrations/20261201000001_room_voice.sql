begin;

create table if not exists public.room_voice_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  session_id uuid not null unique,
  touched_at timestamptz not null default now()
);

create table if not exists public.room_voice_signals (
  id bigint generated always as identity primary key,
  sender_session uuid not null references public.room_voice_sessions(session_id) on delete cascade,
  recipient_session uuid not null references public.room_voice_sessions(session_id) on delete cascade,
  kind text not null check (kind in ('offer', 'answer')),
  sdp text not null check (octet_length(sdp) between 1 and 32768),
  created_at timestamptz not null default now(),
  unique (sender_session, recipient_session, kind)
);
create index if not exists room_voice_signals_recipient on public.room_voice_signals(recipient_session, id);

alter table public.room_voice_sessions enable row level security;
alter table public.room_voice_signals enable row level security;
revoke all on public.room_voice_sessions, public.room_voice_signals from public, anon, authenticated;

create or replace function public.room_voice_allowed(p_room uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    join public.rooms r on r.id = m.room_id and r.active
    join public.profiles p on p.user_id = m.user_id and p.share_presence
    where m.room_id = p_room and m.user_id = p_user and m.updated_at >= now() - interval '2 minutes'
  );
$$;

create or replace function public.room_voice_authorized(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.room_voice_allowed(p_room, auth.uid());
$$;

create or replace function public.room_voice_unblocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists(select 1 from public.user_blocks u
    where (u.blocker_id = a and u.blocked_user_id = b) or (u.blocker_id = b and u.blocked_user_id = a));
$$;

create or replace function public.room_voice_sync(p_room uuid, p_session uuid, p_start boolean, p_after bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  active_sessions uuid[];
begin
  if p_session is null or not public.room_voice_allowed(p_room, caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  if p_start then
    perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261201));
    delete from public.room_voice_sessions where touched_at < now() - interval '1 minute';
    delete from public.room_voice_sessions where user_id = caller;
    insert into public.room_voice_sessions(user_id, room_id, session_id) values (caller, p_room, p_session);
  else
    update public.room_voice_sessions set touched_at = now()
    where user_id = caller and room_id = p_room and session_id = p_session
      and touched_at >= now() - interval '15 seconds';
    if not found then raise exception 'Voice session ended' using errcode = '42501'; end if;
  end if;
  select array_agg(v.session_id) into active_sessions from public.room_voice_sessions v
  where v.room_id = p_room and v.user_id <> caller and v.touched_at >= now() - interval '15 seconds'
    and public.room_voice_allowed(p_room, v.user_id) and public.room_voice_unblocked(caller, v.user_id);
  return jsonb_build_object(
    'peers', coalesce(to_jsonb(active_sessions), '[]'::jsonb),
    'signals', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'sender', s.sender_session, 'type', s.kind, 'sdp', s.sdp) order by s.id)
      from public.room_voice_signals s where s.recipient_session = p_session
        and s.sender_session = any(active_sessions) and s.id > coalesce(p_after, 0)), '[]'::jsonb)
  );
end;
$$;

-- Use the same ordered implementation as 20261201000002 so replaying this
-- migration on a partially upgraded database never restores the older version.
create or replace function public.room_voice_send(p_room uuid, p_session uuid, p_peer uuid, p_type text, p_sdp text)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if p_peer is null or not public.room_voice_allowed(p_room, caller) then
    raise exception 'Voice peer unavailable' using errcode = '42501';
  end if;
  -- Clients poll by signal ID. Serialize inserts for a recipient so a higher ID
  -- cannot become visible before a lower ID for that same recipient commits.
  perform pg_advisory_xact_lock(hashtextextended(p_peer::text, 20261202));
  if not exists (
    select 1 from public.room_voice_sessions a cross join public.room_voice_sessions b
    where a.user_id = caller and a.session_id = p_session and b.session_id = p_peer
      and a.room_id = p_room and b.room_id = p_room and a.user_id <> b.user_id
      and a.touched_at >= now() - interval '15 seconds' and b.touched_at >= now() - interval '15 seconds'
      and public.room_voice_allowed(p_room, caller)
      and public.room_voice_allowed(p_room, b.user_id) and public.room_voice_unblocked(caller, b.user_id)
  ) then raise exception 'Voice peer unavailable' using errcode = '42501'; end if;
  insert into public.room_voice_signals(sender_session, recipient_session, kind, sdp)
  values (p_session, p_peer, p_type, p_sdp) on conflict do nothing;
end;
$$;

create or replace function public.room_voice_leave(p_session uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.room_voice_sessions where session_id = p_session and user_id = auth.uid();
$$;

revoke all on function public.room_voice_allowed(uuid, uuid), public.room_voice_unblocked(uuid, uuid),
  public.room_voice_authorized(uuid), public.room_voice_sync(uuid, uuid, boolean, bigint),
  public.room_voice_send(uuid, uuid, uuid, text, text), public.room_voice_leave(uuid) from public, anon, authenticated;
grant execute on function public.room_voice_authorized(uuid), public.room_voice_sync(uuid, uuid, boolean, bigint),
  public.room_voice_send(uuid, uuid, uuid, text, text), public.room_voice_leave(uuid) to authenticated;

commit;
