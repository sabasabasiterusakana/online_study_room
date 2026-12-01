begin;

create or replace function public.is_room_member(target_room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.room_voice_allowed(target_room_id, auth.uid());
$$;

create or replace function public.get_room_presence(target_room_id uuid)
returns table (
  user_id uuid, nickname text, subject text, topic text, seat_id text,
  is_studying boolean, elapsed_minutes integer, share_study_details boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if not public.is_room_member(target_room_id) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  return query
  select rm.user_id, p.nickname,
    case when p.share_study_details then rm.subject else 'その他' end,
    case when p.share_study_details then rm.topic else '' end,
    rm.seat_id, rm.is_studying,
    case when p.share_study_details and rm.is_studying and rm.session_started_at is not null
      then least(999999, greatest(0, floor(extract(epoch from (now() - rm.session_started_at)) / 60)::integer)) else 0 end,
    p.share_study_details
  from public.room_members rm join public.profiles p on p.user_id = rm.user_id and p.share_presence
  where rm.room_id = target_room_id and rm.updated_at >= now() - interval '2 minutes'
    and public.room_voice_unblocked(caller, rm.user_id)
  order by rm.updated_at desc;
end;
$$;

create or replace function public.get_public_room_presence(target_room_id uuid)
returns table (
  user_id uuid, nickname text, subject text, topic text, seat_id text,
  is_studying boolean, elapsed_minutes integer, share_study_details boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if target_room_id is distinct from '00000000-0000-0000-0000-000000000001'::uuid then
    raise exception 'Room unavailable' using errcode = '42501';
  end if;
  return query select * from public.get_room_presence(target_room_id);
end;
$$;

create function public.get_room_roster(target_room_id uuid)
returns table (
  user_id uuid, nickname text, subject text, topic text, seat_id text,
  is_studying boolean, elapsed_minutes integer, share_study_details boolean,
  today_study_minutes bigint, pet_level integer, avatar_cosmetic text, pet_cosmetic text, avatar_appearance jsonb, pet_species text
)
language sql stable security definer set search_path = '' as $$
  select members.*, case when members.share_study_details then least(999999, coalesce((
    select sum(case when l.study_seconds > 0 then l.study_seconds else l.minutes * 60 end) / 60
    from public.study_logs l where l.user_id = members.user_id
      and l.created_at >= (date_trunc('day', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo')
      and l.created_at < ((date_trunc('day', now() at time zone 'Asia/Tokyo') + interval '1 day') at time zone 'Asia/Tokyo')
  ), 0) + members.elapsed_minutes) else null end,
  pp.level, pp.equipped_avatar_cosmetic, pp.equipped_pet_cosmetic, pp.avatar_appearance, pp.pet_species
  from public.get_room_presence(target_room_id) members
  left join public.pet_progress pp on pp.user_id = members.user_id;
$$;

create function public.clear_private_room_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.room_voice_sessions where user_id = new.user_id;
  delete from public.room_members where user_id = new.user_id;
  return new;
end;
$$;

create trigger clear_private_room_presence after update of share_presence on public.profiles
for each row when (old.share_presence and not new.share_presence)
execute function public.clear_private_room_presence();

revoke all on function public.get_room_roster(uuid), public.clear_private_room_presence() from public, anon, authenticated;
grant execute on function public.get_room_roster(uuid) to authenticated;

commit;
