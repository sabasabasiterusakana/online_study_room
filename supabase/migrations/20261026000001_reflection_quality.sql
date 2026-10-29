  begin;

  -- Content assessment replaces keyword/sentence-count bonuses. Existing XP is kept.
  create function public.valid_reflection_assessment(value jsonb)
  returns boolean language sql immutable set search_path = '' as $$
    select coalesce(
      jsonb_typeof(value) = 'object'
      and value->>'accuracy' in ('supported', 'needs_review', 'uncertain')
      and value->>'specificity' in ('concrete', 'partial', 'vague')
      and jsonb_typeof(value->'accuracyReason') = 'string'
      and char_length(btrim(value->>'accuracyReason')) between 1 and 120
      and jsonb_typeof(value->'specificityReason') = 'string'
      and char_length(btrim(value->>'specificityReason')) between 1 and 120,
      false);
  $$;

  alter table public.study_logs add column assessment jsonb
    check (assessment is null or public.valid_reflection_assessment(assessment));

  create function public.reflection_quality_version()
  returns integer language plpgsql stable security invoker set search_path = '' as $$
  begin
    if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    return 1;
  end;
  $$;
  revoke all on function public.reflection_quality_version() from public, anon;
  grant execute on function public.reflection_quality_version() to authenticated;

  create or replace function public.save_lesson_reflection(p_log jsonb)
  returns jsonb language plpgsql security definer set search_path = '' as $$
  declare
    caller uuid := auth.uid();
    log_id uuid := (p_log->>'id')::uuid;
    original public.study_logs%rowtype;
    current_pet public.pet_progress%rowtype;
    lesson_body text := btrim(p_log->>'body');
    lesson_answer text := coalesce(p_log->>'answer', '');
    earned integer := 0;
    awarded_id uuid;
    levels_gained integer := 0;
    next_level integer;
    next_experience integer;
  begin
    if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    if log_id is null or lesson_body is null or char_length(lesson_body) not between 1 and 700
      or char_length(lesson_answer) > 700 then raise exception 'Invalid reflection'; end if;
    perform pg_advisory_xact_lock(hashtextextended(caller::text, 20261026));
    select * into original from public.study_logs where id = log_id for update;
    if found and original.user_id <> caller then raise exception 'Not permitted' using errcode = '42501'; end if;

    if original.id is null then
      -- A standalone reflection cannot invent study time or study points.
      insert into public.study_logs(id, user_id, subject, topic, body, saved)
      values(log_id, caller, p_log->>'subject', p_log->>'topic', lesson_body, true);
    end if;
    update public.study_logs set body = lesson_body, saved = true,
      feedback = coalesce(p_log->>'feedback', ''), reaction = coalesce(p_log->>'reaction', ''),
      question = coalesce(p_log->>'question', ''), answer = lesson_answer,
      response_source = coalesce(p_log->>'responseSource', 'manual'),
      assessment = case when p_log->>'responseSource' = 'openai' then nullif(p_log->'assessment', 'null'::jsonb) else null end,
      updated_at = clock_timestamp()
      where id = log_id and user_id = caller;

    insert into public.pet_progress(user_id) values(caller) on conflict(user_id) do nothing;
    select * into current_pet from public.pet_progress where user_id = caller for update;
    insert into public.reflection_xp_awards(user_id, log_id) values(caller, log_id)
      on conflict do nothing returning reflection_xp_awards.log_id into awarded_id;
    if awarded_id is not null then
      earned := 10;
      if p_log->>'responseSource' = 'openai'
        and public.valid_reflection_assessment(p_log->'assessment')
        and p_log->'assessment'->>'accuracy' = 'supported' then
        earned := earned + 15 + case p_log->'assessment'->>'specificity'
          when 'concrete' then 10 when 'partial' then 5 else 0 end;
      end if;
    end if;
    next_level := current_pet.level;
    next_experience := current_pet.experience + earned;
    while next_experience >= 100 + greatest(0, next_level - 2) * 50 and next_level < 999 loop
      next_experience := next_experience - (100 + greatest(0, next_level - 2) * 50);
      next_level := next_level + 1;
      levels_gained := levels_gained + 1;
    end loop;
    update public.pet_progress set level = next_level, experience = next_experience, updated_at = clock_timestamp() where user_id = caller;
    return jsonb_build_object('level', next_level, 'experience', next_experience,
      'experienceGained', earned, 'levelsGained', levels_gained);
  end;
  $$;
  revoke all on function public.save_lesson_reflection(jsonb) from public, anon;
  grant execute on function public.save_lesson_reflection(jsonb) to authenticated;


  commit;
