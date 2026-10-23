begin;

alter table public.pet_progress
  add column if not exists pet_species text not null default 'sprout'
  check (pet_species in ('sprout', 'cloud', 'ember'));

commit;
