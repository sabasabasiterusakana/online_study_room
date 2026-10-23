begin;

alter table public.pet_progress
  add column if not exists avatar_appearance jsonb not null default '{"skinTone":"#e9b995","shirtColor":"#d49a78","hairColor":"#4e4137","hairStyle":"short"}'::jsonb;

create or replace function public.save_avatar_appearance(requested_appearance jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  safe_appearance jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(requested_appearance) <> 'object' then raise exception 'Invalid avatar appearance'; end if;

  if coalesce(requested_appearance ->> 'skinTone' not in ('#f4d1b5', '#e9b995', '#c98767', '#875a46'), true)
    or coalesce(requested_appearance ->> 'shirtColor' not in ('#d49a78', '#8b9e83', '#d1ad66', '#8498a1', '#ad8791', '#756c89'), true)
    or coalesce(requested_appearance ->> 'hairColor' not in ('#4e4137', '#78543b', '#d2a45d', '#667b59'), true)
    or coalesce(requested_appearance ->> 'hairStyle' not in ('short', 'long', 'curly'), true) then
    raise exception 'Invalid avatar appearance';
  end if;

  safe_appearance := jsonb_build_object(
    'skinTone', requested_appearance ->> 'skinTone',
    'shirtColor', requested_appearance ->> 'shirtColor',
    'hairColor', requested_appearance ->> 'hairColor',
    'hairStyle', requested_appearance ->> 'hairStyle'
  );

  insert into public.pet_progress (user_id, avatar_appearance)
  values ((select auth.uid()), safe_appearance)
  on conflict (user_id) do update
    set avatar_appearance = excluded.avatar_appearance,
        updated_at = now();

  return safe_appearance;
end;
$$;

revoke all on function public.save_avatar_appearance(jsonb) from public, anon;
grant execute on function public.save_avatar_appearance(jsonb) to authenticated;

commit;
