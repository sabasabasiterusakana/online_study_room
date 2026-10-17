begin;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default 'まなび手' check (char_length(nickname) between 1 and 16),
  avatar_id text not null default 'seedling',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject text not null check (subject in ('数学', '英語', '理科', '国語', '社会', 'その他')),
  topic text not null default '' check (char_length(topic) <= 32),
  body text not null default '' check (char_length(body) <= 700),
  minutes integer not null default 0 check (minutes between 0 and 1440),
  saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists study_logs_user_date_idx on public.study_logs (user_id, created_at desc);

create table if not exists public.pet_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  level integer not null default 2 check (level between 1 and 999),
  experience integer not null default 35 check (experience >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  visibility text not null check (visibility in ('public', 'invite')),
  capacity integer not null check (capacity in (4, 8, 12, 16, 24)),
  invite_code_digest text unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((visibility = 'invite' and invite_code_digest is not null) or visibility = 'public')
);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 16),
  seat_id text not null check (char_length(seat_id) between 1 and 20),
  subject text not null default 'その他' check (subject in ('数学', '英語', '理科', '国語', '社会', 'その他')),
  topic text not null default '' check (char_length(topic) <= 32),
  is_studying boolean not null default false,
  session_started_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (room_id, user_id),
  unique (room_id, seat_id)
);
create index if not exists room_members_room_idx on public.room_members (room_id, updated_at desc);

create or replace function public.is_room_member(target_room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.room_members rm where rm.room_id = target_room_id and rm.user_id = (select auth.uid()));
$$;
revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;

create or replace function public.join_public_room(target_room_id uuid, requested_seat text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target public.rooms%rowtype;
  current_nickname text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if requested_seat is null or char_length(requested_seat) not between 1 and 20 then raise exception 'Invalid seat'; end if;
  select * into target from public.rooms where id = target_room_id for update;
  if not found or target.visibility <> 'public' or not target.active then raise exception 'Room unavailable'; end if;
  delete from public.room_members
    where room_id = target.id and user_id <> (select auth.uid()) and updated_at < now() - interval '2 minutes';
  if exists (select 1 from public.room_members where room_id = target.id and user_id = (select auth.uid())) then
    update public.room_members set seat_id = requested_seat, updated_at = now() where room_id = target.id and user_id = (select auth.uid());
    return target.id;
  end if;
  if (select count(*) from public.room_members where room_id = target.id) >= target.capacity then raise exception 'Room is full'; end if;
  select nickname into current_nickname from public.profiles where user_id = (select auth.uid());
  insert into public.room_members (room_id, user_id, nickname, seat_id)
  values (target.id, (select auth.uid()), coalesce(current_nickname, 'まなび手'), requested_seat);
  return target.id;
end;
$$;
revoke all on function public.join_public_room(uuid, text) from public, anon;
grant execute on function public.join_public_room(uuid, text) to authenticated;

create or replace function public.leave_room(target_room_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.room_members where room_id = target_room_id and user_id = (select auth.uid());
$$;
revoke all on function public.leave_room(uuid) from public, anon;
grant execute on function public.leave_room(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.study_logs enable row level security;
alter table public.pet_progress enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;

revoke all on public.profiles, public.study_logs, public.pet_progress, public.rooms, public.room_members from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.study_logs, public.pet_progress to authenticated;
grant select on public.rooms to authenticated;
grant select, update, delete on public.room_members to authenticated;

drop policy if exists profiles_owner_select on public.profiles;
create policy profiles_owner_select on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists profiles_owner_insert on public.profiles;
create policy profiles_owner_insert on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists profiles_owner_update on public.profiles;
create policy profiles_owner_update on public.profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists profiles_owner_delete on public.profiles;
create policy profiles_owner_delete on public.profiles for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists study_logs_owner_select on public.study_logs;
create policy study_logs_owner_select on public.study_logs for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists study_logs_owner_insert on public.study_logs;
create policy study_logs_owner_insert on public.study_logs for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists study_logs_owner_update on public.study_logs;
create policy study_logs_owner_update on public.study_logs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists study_logs_owner_delete on public.study_logs;
create policy study_logs_owner_delete on public.study_logs for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists pet_progress_owner_select on public.pet_progress;
create policy pet_progress_owner_select on public.pet_progress for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists pet_progress_owner_insert on public.pet_progress;
create policy pet_progress_owner_insert on public.pet_progress for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists pet_progress_owner_update on public.pet_progress;
create policy pet_progress_owner_update on public.pet_progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists pet_progress_owner_delete on public.pet_progress;
create policy pet_progress_owner_delete on public.pet_progress for delete to authenticated using ((select auth.uid()) = user_id);
drop policy if exists rooms_member_select on public.rooms;
create policy rooms_member_select on public.rooms for select to authenticated using (visibility = 'public' or owner_id = (select auth.uid()) or public.is_room_member(id));
drop policy if exists rooms_owner_insert on public.rooms;
create policy rooms_owner_insert on public.rooms for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists rooms_owner_update on public.rooms;
create policy rooms_owner_update on public.rooms for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists rooms_owner_delete on public.rooms;
create policy rooms_owner_delete on public.rooms for delete to authenticated using (owner_id = (select auth.uid()));
drop policy if exists room_members_same_room_select on public.room_members;
create policy room_members_same_room_select on public.room_members for select to authenticated using (public.is_room_member(room_id));
drop policy if exists room_members_owner_update on public.room_members;
create policy room_members_owner_update on public.room_members for update to authenticated using (user_id = (select auth.uid()) and public.is_room_member(room_id)) with check (user_id = (select auth.uid()) and public.is_room_member(room_id));
drop policy if exists room_members_owner_delete on public.room_members;
create policy room_members_owner_delete on public.room_members for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert on realtime.messages to authenticated;
drop policy if exists "Signed-in learners can read public room presence" on realtime.messages;
create policy "Signed-in learners can read public room presence" on realtime.messages for select to authenticated using (realtime.topic() = 'room:public' and extension = 'presence');
drop policy if exists "Joined learners can publish public room presence" on realtime.messages;
create policy "Joined learners can publish public room presence" on realtime.messages for insert to authenticated with check (
  realtime.topic() = 'room:public'
  and extension = 'presence'
  and public.is_room_member('00000000-0000-0000-0000-000000000001'::uuid)
);

insert into public.rooms (id, name, visibility, capacity)
values ('00000000-0000-0000-0000-000000000001', '窓ぎわの自習室', 'public', 4)
on conflict (id) do nothing;

commit;
