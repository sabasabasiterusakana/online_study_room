begin;

create or replace function public.move_room_seat(target_room_id uuid, requested_seat text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  target public.rooms%rowtype;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if requested_seat is null or char_length(requested_seat) not between 1 and 20 then raise exception 'Invalid seat'; end if;

  select * into target
  from public.rooms
  where id = target_room_id and active
  for update;
  if not found then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;

  delete from public.room_members
  where room_id = target_room_id
    and user_id <> current_user_id
    and updated_at < now() - interval '2 minutes';

  if exists (
    select 1 from public.room_members
    where room_id = target_room_id
      and seat_id = requested_seat
      and user_id <> current_user_id
  ) then raise exception 'Seat is occupied'; end if;

  update public.room_members
  set seat_id = requested_seat, updated_at = now()
  where room_id = target_room_id and user_id = current_user_id;
end;
$$;

revoke all on function public.move_room_seat(uuid, text) from public, anon;
grant execute on function public.move_room_seat(uuid, text) to authenticated;

commit;
