begin;

create table public.study_streak_starts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  start_day date not null
);

alter table public.study_streak_starts enable row level security;
revoke all on public.study_streak_starts from public, anon, authenticated;

create function public.get_study_streak()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  today date := (statement_timestamp() at time zone 'Asia/Tokyo')::date;
  cutoff date;
  study_days date[];
  day_index integer;
  activity record;
  last_study_day date;
  last_award_day date;
  last_protection_day date;
  streak_days integer := 0;
  leaves integer := 0;
  missed_days integer := 0;
  protected_days integer;
begin
  if caller is null then raise exception 'Authentication required'; end if;

  select start_day into cutoff from public.study_streak_starts where user_id = caller;
  select array_agg(daily.day order by daily.day) into study_days
  from (
    select (log.created_at at time zone 'Asia/Tokyo')::date as day
    from public.study_logs log
    where log.user_id = caller
      and log.created_at >= coalesce(cutoff::timestamp at time zone 'Asia/Tokyo', '-infinity'::timestamptz)
      and log.created_at < ((today + 1)::timestamp at time zone 'Asia/Tokyo')
    group by 1
    having sum(coalesce(nullif(log.study_seconds, 0), log.minutes * 60)) >= 60
  ) daily;

  if cutoff is null then
    cutoff := today;
    day_index := coalesce(cardinality(study_days), 0);
    if study_days[day_index] >= today - 1 then
      cutoff := study_days[day_index];
      while day_index > 1 and study_days[day_index - 1] = cutoff - 1 loop
        day_index := day_index - 1;
        cutoff := study_days[day_index];
      end loop;
    end if;
    insert into public.study_streak_starts (user_id, start_day) values (caller, cutoff)
    on conflict (user_id) do nothing;
    select start_day into cutoff from public.study_streak_starts where user_id = caller;
  end if;

  -- Use today as the final boundary, after any study recorded today.
  for activity in
    select study_day as day, true as studied from unnest(study_days) as date_list(study_day)
      where study_day >= cutoff
    union all select today, false
    order by day, studied desc
  loop
    if last_study_day is not null then
      missed_days := greatest(0, activity.day - last_study_day - 1);
      protected_days := least(missed_days, leaves);
      if protected_days > 0 then
        leaves := leaves - protected_days;
        last_protection_day := last_study_day + protected_days;
        missed_days := missed_days - protected_days;
      end if;
      if missed_days > 0 then streak_days := 0; end if;
    end if;
    exit when not activity.studied;
    missed_days := 0;
    last_study_day := activity.day;
    streak_days := streak_days + 1;
    if streak_days in (7, 14) or streak_days % 30 = 0 then
      leaves := leaves + 1;
      last_award_day := activity.day;
    end if;
  end loop;

  return jsonb_build_object(
    'days', streak_days,
    'nextMilestone', case when streak_days < 7 then 7 when streak_days < 14 then 14 else (streak_days / 30 + 1) * 30 end,
    'leaves', leaves,
    'lastAwardDay', to_char(last_award_day, 'YYYY-MM-DD'),
    'lastProtectionDay', to_char(last_protection_day, 'YYYY-MM-DD'),
    'petMood', case when missed_days >= 3 then 'asleep' when missed_days > 0 then 'drowsy' else 'awake' end
  );
end;
$$;

revoke all on function public.get_study_streak() from public, anon, authenticated;
grant execute on function public.get_study_streak() to authenticated;

commit;
