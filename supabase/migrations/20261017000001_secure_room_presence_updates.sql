begin;

revoke select, update, delete on public.room_members from authenticated;
drop policy if exists room_members_same_room_select on public.room_members;
drop policy if exists room_members_owner_update on public.room_members;
drop policy if exists room_members_owner_delete on public.room_members;

create or replace function public.update_public_room_presence(
  target_room_id uuid,
  requested_subject text,
  requested_topic text,
  requested_is_studying boolean,
  elapsed_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_nickname text;
  current_share_presence boolean;
  current_share_details boolean;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if target_room_id <> '00000000-0000-0000-0000-000000000001'::uuid then raise exception 'Room unavailable'; end if;
  if not exists (select 1 from public.rooms where id = target_room_id and visibility = 'public' and active) then raise exception 'Room unavailable'; end if;
  if requested_subject is null or requested_subject not in ('数学', '英語', '理科', '国語', '社会', 'その他') then raise exception 'Invalid subject'; end if;
  if requested_topic is null or char_length(requested_topic) > 32 then raise exception 'Invalid topic'; end if;
  if requested_is_studying is null then raise exception 'Invalid study state'; end if;
  if elapsed_minutes is null or elapsed_minutes < 0 or elapsed_minutes > 999999 then raise exception 'Invalid elapsed time'; end if;

  select nickname, share_presence, share_study_details
    into current_nickname, current_share_presence, current_share_details
    from public.profiles
    where user_id = current_user_id;
  if not found or not current_share_presence then raise exception 'Presence sharing is disabled'; end if;
  if not exists (
    select 1 from public.room_members
    where room_id = target_room_id and user_id = current_user_id
  ) then raise exception 'Room membership required'; end if;

  update public.room_members
  set nickname = current_nickname,
      subject = case when current_share_details then requested_subject else 'その他' end,
      topic = case when current_share_details then requested_topic else '' end,
      is_studying = requested_is_studying,
      session_started_at = case
        when requested_is_studying then now() - make_interval(mins => elapsed_minutes)
        else null
      end,
      updated_at = now()
  where room_id = target_room_id and user_id = current_user_id;
end;
$$;

revoke all on function public.update_public_room_presence(uuid, text, text, boolean, integer) from public, anon;
grant execute on function public.update_public_room_presence(uuid, text, text, boolean, integer) to authenticated;

create or replace function public.get_public_room_presence(target_room_id uuid)
returns table (
  user_id uuid,
  nickname text,
  subject text,
  topic text,
  seat_id text,
  is_studying boolean,
  elapsed_minutes integer,
  share_study_details boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if target_room_id <> '00000000-0000-0000-0000-000000000001'::uuid then raise exception 'Room unavailable'; end if;
  if not exists (select 1 from public.rooms where id = target_room_id and visibility = 'public' and active) then raise exception 'Room unavailable'; end if;
  if not public.is_room_member(target_room_id) then raise exception 'Room membership required'; end if;

  return query
  select rm.user_id,
         p.nickname,
         case when p.share_study_details then rm.subject else 'その他' end,
         case when p.share_study_details then rm.topic else '' end,
         rm.seat_id,
         rm.is_studying,
         case
           when rm.is_studying and rm.session_started_at is not null
             then least(999999, greatest(0, floor(extract(epoch from (now() - rm.session_started_at)) / 60)::integer))
           else 0
         end,
         p.share_study_details
  from public.room_members rm
  join public.profiles p on p.user_id = rm.user_id
  where rm.room_id = target_room_id
    and rm.updated_at >= now() - interval '2 minutes'
  order by rm.updated_at desc;
end;
$$;

revoke all on function public.get_public_room_presence(uuid) from public, anon;
grant execute on function public.get_public_room_presence(uuid) to authenticated;

commit;
