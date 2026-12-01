begin;

create table public.room_chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default clock_timestamp(),
  unique (room_id, author_id, request_id)
);
create index room_chat_latest on public.room_chat_messages(room_id, created_at desc, id desc);
create index room_chat_author_rate on public.room_chat_messages(author_id, created_at desc);
create index room_chat_cleanup on public.room_chat_messages(created_at);

alter table public.room_chat_messages enable row level security;
revoke all on public.room_chat_messages from public, anon, authenticated;

alter table public.room_reports add column chat_message_id uuid;
create unique index room_chat_one_report_per_message on public.room_reports(reporter_id, chat_message_id)
  where chat_message_id is not null;

create function public.get_room_chat(p_room uuid)
returns table(id uuid, author_id uuid, nickname text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if not public.room_voice_allowed(p_room, caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  return query
    select m.id, m.author_id, p.nickname, m.body, m.created_at
    from public.room_chat_messages m
    join public.profiles p on p.user_id = m.author_id and p.share_presence
    where m.room_id = p_room and m.created_at >= now() - interval '24 hours'
      and public.room_voice_unblocked(caller, m.author_id)
    order by m.created_at desc, m.id desc limit 50;
end;
$$;

create function public.send_room_chat(p_room uuid, p_request uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  message_id uuid;
  saved_body text;
  content text;
begin
  if not public.room_voice_allowed(p_room, caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  if p_request is null or p_body is null or octet_length(p_body) > 1200 then
    raise exception 'Invalid message' using errcode = '22023';
  end if;
  content := regexp_replace(p_body, '^[[:space:]　]+|[[:space:]　]+$', '', 'g');
  if char_length(content) not between 1 and 300 then raise exception 'Invalid message' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261203));
  if not public.room_voice_allowed(p_room, caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  select m.id, m.body into message_id, saved_body from public.room_chat_messages m
    where m.room_id = p_room and m.author_id = caller and m.request_id = p_request;
  if found then
    if saved_body <> content then raise exception 'Request already used' using errcode = '22023'; end if;
    return message_id;
  end if;
  if (select count(*) from public.room_chat_messages m where m.author_id = caller and m.created_at > clock_timestamp() - interval '10 seconds') >= 6
    or (select count(*) from public.room_chat_messages m where m.author_id = caller and m.created_at > clock_timestamp() - interval '1 minute') >= 30 then
    raise exception 'Chat rate limit' using errcode = 'P0001';
  end if;
  delete from public.room_chat_messages m where m.id in (
    select old.id from public.room_chat_messages old
    where old.created_at < now() - interval '24 hours'
    order by old.created_at limit 100 for update skip locked
  );
  insert into public.room_chat_messages(room_id, author_id, request_id, body)
  values (p_room, caller, p_request, content) returning id into message_id;
  return message_id;
end;
$$;

create function public.moderate_room_chat(p_room uuid, p_message uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  target uuid;
  content text;
begin
  if not public.room_voice_allowed(p_room, caller) then
    raise exception 'Room membership required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('report', 'block') then raise exception 'Invalid action' using errcode = '22023'; end if;
  if p_action = 'report' then
    perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261204));
    if not public.room_voice_allowed(p_room, caller) then raise exception 'Room membership required' using errcode = '42501'; end if;
  end if;
  select m.author_id, m.body into target, content from public.room_chat_messages m
    join public.profiles p on p.user_id = m.author_id and p.share_presence
    where m.room_id = p_room and m.id = p_message and m.author_id <> caller
      and m.created_at >= now() - interval '24 hours'
      and public.room_voice_unblocked(caller, m.author_id);
  if not found then raise exception 'Message unavailable' using errcode = '42501'; end if;

  if p_action = 'block' then
    insert into public.user_blocks(blocker_id, blocked_user_id) values(caller, target) on conflict do nothing;
  else
    if exists(select 1 from public.room_reports where reporter_id = caller and chat_message_id = p_message) then return; end if;
    if (select count(*) from public.room_reports where reporter_id = caller and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'Report limit reached' using errcode = 'P0001';
    end if;
    insert into public.room_reports(reporter_id, reported_user_id, room_id, category, details, chat_message_id)
    values(caller, target, p_room, 'other', 'チャットの通報：' || content, p_message)
    on conflict do nothing;
  end if;
end;
$$;

revoke all on function public.get_room_chat(uuid), public.send_room_chat(uuid, uuid, text),
  public.moderate_room_chat(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.get_room_chat(uuid), public.send_room_chat(uuid, uuid, text),
  public.moderate_room_chat(uuid, uuid, text) to authenticated;

commit;
