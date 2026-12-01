begin;

create function public.request_room_friend(p_room uuid, p_target uuid)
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
    where r.id = p_room and r.active and a.updated_at >= now() - interval '2 minutes'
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

revoke all on function public.request_room_friend(uuid, uuid) from public, anon;
grant execute on function public.request_room_friend(uuid, uuid) to authenticated;

commit;
