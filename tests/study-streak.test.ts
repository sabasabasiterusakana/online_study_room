import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { formatTokyoDay, getStreakStartDay, getStudyDays, getStudyStreak, getTokyoDay, getTokyoMidnight, type StudyStreak } from "@manabi/study-core";

const today = getTokyoDay(Date.parse("2026-11-29T03:00:00Z"));
const consecutive = (end: number, length: number) => Array.from({ length }, (_, index) => end - length + index + 1);
const log = (day: number, studySeconds = 60, minutes = 1) => ({
  createdAt: new Date(getTokyoMidnight(day)).toISOString(), studySeconds, minutes,
});

test("a study day requires a total minute and changes at Tokyo midnight", () => {
  const midnight = getTokyoMidnight(today);
  assert.equal(getTokyoDay(midnight - 1), today - 1);
  assert.equal(getTokyoDay(midnight), today);
  const studyDays = getStudyDays([
    log(today - 3, 59), log(today - 2, 59), log(today - 2, 1),
    log(today - 1, 0), log(today, 0, 0), log(today + 1),
  ], today);
  assert.deepEqual(studyDays, [today - 2, today - 1]);
  assert.equal(getStreakStartDay(studyDays, today), today - 2);
  assert.equal(getStreakStartDay(consecutive(today - 2, 30), today), today);
});

test("leaves are earned at milestones, protect one day each and never advance a milestone", () => {
  const anchor = today - 59;
  const activity = consecutive(today, 60);
  for (const [days, leaves, nextMilestone] of [[7, 1, 14], [14, 2, 30], [30, 3, 60], [60, 4, 90]]) {
    const snapshot = getStudyStreak(activity, anchor, anchor + days - 1);
    assert.equal(snapshot.days, days);
    assert.equal(snapshot.leaves, leaves);
    assert.equal(snapshot.nextMilestone, nextMilestone);
  }
  const afterRest = getStudyStreak(activity, anchor, today + 3);
  assert.equal(afterRest.days, 60);
  assert.equal(afterRest.leaves, 2);
  assert.equal(afterRest.lastProtectionDay, formatTokyoDay(today + 2));
  assert.equal(getStudyStreak([...activity, today + 3], anchor, today + 3).days, 61);
  assert.equal(getStudyStreak(activity, anchor, today + 5).petMood, "awake");
  const afterBreak = getStudyStreak(activity, anchor, today + 6);
  assert.equal(afterBreak.days, 0);
  assert.equal(afterBreak.leaves, 0);
  assert.equal(afterBreak.petMood, "drowsy");
  assert.equal(getStudyStreak(activity, anchor, today + 8).petMood, "asleep");
  const restart = getStudyStreak([...activity, today + 8], anchor, today + 8);
  assert.equal(restart.days, 1);
  assert.equal(restart.petMood, "awake");
});

test("Postgres replays the same streak as the demo, survives repeated calls and isolates accounts", async () => {
  const db = new PGlite();
  const first = "00000000-0000-0000-0000-000000000001";
  const second = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table study_logs(user_id uuid, created_at timestamptz, study_seconds integer, minutes integer);
    `);
    await db.exec(await readFile("supabase/migrations/20261129000000_study_streak.sql", "utf8"));
    await db.query("insert into auth.users values ($1), ($2)", [first, second]);
    const clock = await db.query<{ day: number }>("select (now() at time zone 'Asia/Tokyo')::date - date '1970-01-01' as day");
    const today = clock.rows[0].day;
    const old = consecutive(today - 20, 7);
    const initial = consecutive(today - 1, 14);
    const insertLog = (user: string, at: ReturnType<typeof log>) => db.query(
      "insert into study_logs values ($1, $2, $3, $4)", [user, at.createdAt, at.studySeconds, at.minutes],
    );
    for (const day of [...old, ...initial]) await insertLog(first, log(day, 0));
    await insertLog(second, log(today, 59));
    await insertLog(second, log(today, 1));
    await insertLog(second, log(today + 1));
    const login = (id: string) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    const get = async () => (await db.query<{ snapshot: StudyStreak }>(
      "select public.get_study_streak() as snapshot",
    )).rows[0].snapshot;
    await db.exec("set role anon");
    await assert.rejects(get(), /permission denied/);
    await db.exec("set role authenticated");
    await login(first);
    const expected = getStudyStreak(initial, initial[0], today);
    assert.deepEqual(await get(), expected);
    assert.deepEqual(await get(), expected);
    await assert.rejects(db.query("select * from study_streak_starts"), /permission denied/);
    await login(second);
    assert.deepEqual(await get(), getStudyStreak([today], today, today));

    await db.exec("reset role");
    await db.query("delete from study_logs where user_id = $1 and created_at = $2", [first, log(today - 2).createdAt]);
    await db.exec("set role authenticated");
    await login(first);
    const remaining = initial.filter((day) => day !== today - 2);
    const recalculated = getStudyStreak(remaining, initial[0], today);
    assert.deepEqual(await get(), recalculated);
    assert.equal(recalculated.leaves, 0);
    assert.equal(recalculated.lastProtectionDay, formatTokyoDay(today - 2));

    await db.exec("reset role");
    await db.query("delete from auth.users where id = $1", [first]);
    assert.equal((await db.query("select 1 from study_streak_starts where user_id = $1", [first])).rows.length, 0);
  } finally {
    await db.close();
  }
});
