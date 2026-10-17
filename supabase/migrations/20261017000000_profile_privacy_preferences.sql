begin;

alter table public.profiles
  add column if not exists share_presence boolean not null default true,
  add column if not exists share_study_details boolean not null default true;

create or replace function public.can_share_presence()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where user_id = (select auth.uid())
      and share_presence = true
  );
$$;
revoke all on function public.can_share_presence() from public, anon;
grant execute on function public.can_share_presence() to authenticated;

create or replace function public.join_public_room(target_room_id uuid, requested_seat text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.rooms%rowtype;
  current_nickname text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not public.can_share_presence() then raise exception 'Presence sharing is disabled'; end if;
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

create or replace function public.get_public_room_seats(target_room_id uuid)
returns table (seat_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select rm.seat_id
  from public.rooms r
  join public.room_members rm on rm.room_id = r.id
  where (select auth.uid()) is not null
    and r.id = target_room_id
    and r.visibility = 'public'
    and r.active
    and rm.user_id <> (select auth.uid())
    and rm.updated_at >= now() - interval '2 minutes';
$$;
revoke all on function public.get_public_room_seats(uuid) from public, anon;
grant execute on function public.get_public_room_seats(uuid) to authenticated;

drop policy if exists "Signed-in learners can read public room presence" on realtime.messages;
create policy "Room members can read public room presence"
on realtime.messages for select to authenticated
using (
  realtime.topic() = 'room:public'
  and extension = 'presence'
  and public.is_room_member('00000000-0000-0000-0000-000000000001'::uuid)
);

drop policy if exists "Joined learners can publish public room presence" on realtime.messages;
create policy "Joined learners can publish public room presence"
on realtime.messages for insert to authenticated
with check (
  realtime.topic() = 'room:public'
  and extension = 'presence'
  and public.is_room_member('00000000-0000-0000-0000-000000000001'::uuid)
  and public.can_share_presence()
);

commit;
