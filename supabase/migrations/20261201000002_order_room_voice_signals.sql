begin;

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

revoke all on function public.room_voice_send(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.room_voice_send(uuid, uuid, uuid, text, text) to authenticated;

commit;
