begin;

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id),
  check (blocker_id <> blocked_user_id)
);

create table if not exists public.room_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  category text not null check (category in ('harassment', 'inappropriate_name', 'privacy', 'other')),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'new' check (status in ('new', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reporter_id <> reported_user_id)
);

create index if not exists room_reports_status_created_idx on public.room_reports (status, created_at desc);
alter table public.user_blocks enable row level security;
alter table public.room_reports enable row level security;
revoke all on public.user_blocks, public.room_reports from anon, authenticated;

create or replace function public.block_room_member(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if target_user_id is null or target_user_id = current_user_id then raise exception 'Invalid user'; end if;
  if not exists (select 1 from public.room_members a join public.room_members b on a.room_id = b.room_id where a.user_id = current_user_id and b.user_id = target_user_id and a.room_id = '00000000-0000-0000-0000-000000000001'::uuid and a.updated_at >= now() - interval '2 minutes' and b.updated_at >= now() - interval '2 minutes') then raise exception 'Room membership required'; end if;
  insert into public.user_blocks (blocker_id, blocked_user_id) values (current_user_id, target_user_id) on conflict do nothing;
end;
$$;

create or replace function public.unblock_user(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  delete from public.user_blocks where blocker_id = (select auth.uid()) and blocked_user_id = target_user_id;
end;
$$;

create or replace function public.get_blocked_users()
returns table (user_id uuid, nickname text) language sql stable security definer set search_path = '' as $$
  select b.blocked_user_id, p.nickname from public.user_blocks b join public.profiles p on p.user_id = b.blocked_user_id where b.blocker_id = (select auth.uid()) order by b.created_at desc;
$$;

create or replace function public.submit_room_report(target_user_id uuid, target_room_id uuid, report_category text, report_details text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := (select auth.uid()); report_id uuid;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if target_user_id is null or target_user_id = current_user_id then raise exception 'Invalid user'; end if;
  if target_room_id <> '00000000-0000-0000-0000-000000000001'::uuid then raise exception 'Room unavailable'; end if;
  if report_category not in ('harassment', 'inappropriate_name', 'privacy', 'other') then raise exception 'Invalid category'; end if;
  if char_length(coalesce(report_details, '')) > 500 then raise exception 'Details too long'; end if;
  if not exists (select 1 from public.room_members a join public.room_members b on a.room_id = b.room_id where a.room_id = target_room_id and a.user_id = current_user_id and b.user_id = target_user_id and a.updated_at >= now() - interval '2 minutes' and b.updated_at >= now() - interval '2 minutes') then raise exception 'Room membership required'; end if;
  if (select count(*) from public.room_reports where reporter_id = current_user_id and created_at > now() - interval '1 hour') >= 10 then raise exception 'Report limit reached'; end if;
  insert into public.room_reports (reporter_id, reported_user_id, room_id, category, details) values (current_user_id, target_user_id, target_room_id, report_category, coalesce(report_details, '')) returning id into report_id;
  return report_id;
end;
$$;

revoke all on function public.block_room_member(uuid), public.unblock_user(uuid), public.get_blocked_users(), public.submit_room_report(uuid, uuid, text, text) from public, anon;
grant execute on function public.block_room_member(uuid), public.unblock_user(uuid), public.get_blocked_users(), public.submit_room_report(uuid, uuid, text, text) to authenticated;

create or replace function public.get_public_room_presence(target_room_id uuid)
returns table (user_id uuid, nickname text, subject text, topic text, seat_id text, is_studying boolean, elapsed_minutes integer, share_study_details boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if target_room_id <> '00000000-0000-0000-0000-000000000001'::uuid then raise exception 'Room unavailable'; end if;
  if not exists (select 1 from public.rooms where id = target_room_id and visibility = 'public' and active) then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;
  return query
  select rm.user_id, p.nickname,
    case when p.share_study_details then rm.subject else 'その他' end,
    case when p.share_study_details then rm.topic else '' end,
    rm.seat_id, rm.is_studying,
    case when rm.is_studying and rm.session_started_at is not null then least(999999, greatest(0, floor(extract(epoch from (now() - rm.session_started_at)) / 60)::integer)) else 0 end,
    p.share_study_details
  from public.room_members rm join public.profiles p on p.user_id = rm.user_id
  where rm.room_id = target_room_id and rm.updated_at >= now() - interval '2 minutes'
    and not exists (select 1 from public.user_blocks b where (b.blocker_id = (select auth.uid()) and b.blocked_user_id = rm.user_id) or (b.blocker_id = rm.user_id and b.blocked_user_id = (select auth.uid())))
  order by rm.updated_at desc;
end;
$$;
revoke all on function public.get_public_room_presence(uuid) from public, anon;
grant execute on function public.get_public_room_presence(uuid) to authenticated;

commit;
