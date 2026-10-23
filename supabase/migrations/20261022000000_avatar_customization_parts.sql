begin;

alter table public.pet_progress
  alter column avatar_appearance set default '{"skinTone":"#e9b995","shirtColor":"#d49a78","hairColor":"#4e4137","hairStyle":"short","fringeStyle":"natural","eyeStyle":"round","browStyle":"soft","mouthStyle":"smile","faceShape":"soft","outfitStyle":"tee","accessoryStyle":"none"}'::jsonb;

update public.pet_progress
set avatar_appearance = '{"fringeStyle":"natural","eyeStyle":"round","browStyle":"soft","mouthStyle":"smile","faceShape":"soft","outfitStyle":"tee","accessoryStyle":"none"}'::jsonb || avatar_appearance
where not (avatar_appearance ?& array['fringeStyle','eyeStyle','browStyle','mouthStyle','faceShape','outfitStyle','accessoryStyle']);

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
  if requested_appearance is null or jsonb_typeof(requested_appearance) <> 'object' then raise exception 'Invalid avatar appearance'; end if;

  if coalesce(requested_appearance ->> 'skinTone', '#e9b995') not in ('#f4d1b5', '#e9b995', '#c98767', '#875a46')
    or coalesce(requested_appearance ->> 'shirtColor', '#d49a78') not in ('#d49a78', '#8b9e83', '#d1ad66', '#8498a1', '#ad8791', '#756c89')
    or coalesce(requested_appearance ->> 'hairColor', '#4e4137') not in ('#4e4137', '#78543b', '#d2a45d', '#667b59')
    or coalesce(requested_appearance ->> 'hairStyle', 'short') not in ('short', 'mash', 'center', 'bob', 'long', 'curly', 'fluffy')
    or coalesce(requested_appearance ->> 'fringeStyle', 'natural') not in ('natural', 'straight', 'split', 'side', 'none')
    or coalesce(requested_appearance ->> 'eyeStyle', 'round') not in ('round', 'calm', 'narrow')
    or coalesce(requested_appearance ->> 'browStyle', 'soft') not in ('soft', 'straight', 'angled', 'none')
    or coalesce(requested_appearance ->> 'mouthStyle', 'smile') not in ('smile', 'line', 'open', 'none')
    or coalesce(requested_appearance ->> 'faceShape', 'soft') not in ('soft', 'round', 'square', 'long')
    or coalesce(requested_appearance ->> 'outfitStyle', 'tee') not in ('tee', 'hoodie', 'sweater', 'shirt', 'vest')
    or coalesce(requested_appearance ->> 'accessoryStyle', 'none') not in ('none', 'glasses', 'beanie', 'headband', 'hairpin', 'cap') then
    raise exception 'Invalid avatar appearance';
  end if;

  safe_appearance := jsonb_build_object(
    'skinTone', coalesce(requested_appearance ->> 'skinTone', '#e9b995'),
    'shirtColor', coalesce(requested_appearance ->> 'shirtColor', '#d49a78'),
    'hairColor', coalesce(requested_appearance ->> 'hairColor', '#4e4137'),
    'hairStyle', coalesce(requested_appearance ->> 'hairStyle', 'short'),
    'fringeStyle', coalesce(requested_appearance ->> 'fringeStyle', 'natural'),
    'eyeStyle', coalesce(requested_appearance ->> 'eyeStyle', 'round'),
    'browStyle', coalesce(requested_appearance ->> 'browStyle', 'soft'),
    'mouthStyle', coalesce(requested_appearance ->> 'mouthStyle', 'smile'),
    'faceShape', coalesce(requested_appearance ->> 'faceShape', 'soft'),
    'outfitStyle', coalesce(requested_appearance ->> 'outfitStyle', 'tee'),
    'accessoryStyle', coalesce(requested_appearance ->> 'accessoryStyle', 'none')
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
