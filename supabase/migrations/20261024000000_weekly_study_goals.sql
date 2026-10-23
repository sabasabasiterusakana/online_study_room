begin;

create table if not exists public.study_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  weekly_goal_minutes integer,
  updated_at timestamptz not null default now(),
  constraint study_preferences_weekly_goal_minutes_valid
    check (weekly_goal_minutes is null or (weekly_goal_minutes between 15 and 10080 and weekly_goal_minutes % 15 = 0))
);

alter table public.study_preferences enable row level security;
revoke all on public.study_preferences from anon, authenticated;
grant select, insert, update on public.study_preferences to authenticated;

drop policy if exists study_preferences_owner_select on public.study_preferences;
create policy study_preferences_owner_select on public.study_preferences
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists study_preferences_owner_insert on public.study_preferences;
create policy study_preferences_owner_insert on public.study_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists study_preferences_owner_update on public.study_preferences;
create policy study_preferences_owner_update on public.study_preferences
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
