begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pet_progress' and column_name = 'points'
  ) then
    alter table public.pet_progress add column points integer not null default 0 check (points >= 0);
    update public.pet_progress as pet
    set points = coalesce((select sum(log.minutes) from public.study_logs as log where log.user_id = pet.user_id), 0);
  end if;
end $$;

insert into public.pet_progress (user_id, points)
select user_id, sum(minutes)::integer
from public.study_logs
group by user_id
on conflict (user_id) do nothing;

alter table public.pet_progress
  add column if not exists owned_cosmetics text[] not null default '{}',
  add column if not exists equipped_avatar_cosmetic text,
  add column if not exists equipped_pet_cosmetic text;

alter table public.pet_progress
  drop constraint if exists pet_progress_owned_cosmetics_check,
  add constraint pet_progress_owned_cosmetics_check
    check (owned_cosmetics <@ array['avatar-leaf-cap', 'avatar-round-glasses', 'avatar-sun-pin', 'pet-flower-crown', 'pet-coral-scarf', 'pet-golden-sprout']::text[]),
  drop constraint if exists pet_progress_equipped_avatar_cosmetic_check,
  add constraint pet_progress_equipped_avatar_cosmetic_check
    check (equipped_avatar_cosmetic is null or equipped_avatar_cosmetic = any (array['avatar-leaf-cap', 'avatar-round-glasses', 'avatar-sun-pin']::text[])),
  drop constraint if exists pet_progress_equipped_pet_cosmetic_check,
  add constraint pet_progress_equipped_pet_cosmetic_check
    check (equipped_pet_cosmetic is null or equipped_pet_cosmetic = any (array['pet-flower-crown', 'pet-coral-scarf', 'pet-golden-sprout']::text[]));

commit;
