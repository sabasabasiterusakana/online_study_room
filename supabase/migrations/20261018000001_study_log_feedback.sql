begin;

alter table public.study_logs
  add column if not exists feedback text not null default ''
  check (char_length(feedback) <= 240);

commit;
