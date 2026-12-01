begin;

alter table public.profiles
  alter column share_presence set default false,
  alter column share_study_details set default false;

commit;
