import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { studyCosmetics } from "@manabi/study-core";
import { PGlite } from "@electric-sql/pglite";

test("Postgres owns rewards, binds AI reviews and records elapsed study time", async () => {
  const db = new PGlite();
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [alice, bob, reviewId, freeId, pomodoroId] = [1, 2, 3, 4, 5].map(id);
  const review = { accuracy: "supported", specificity: "concrete", accuracyReason: "Verified", specificityReason: "Example" };
  const lesson = { subject: "数学", topic: "数", body: "例を挙げて説明した", question: "ほかには？", answer: "二つある" };
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema realtime;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table realtime.messages(id uuid, extension text);
      alter table realtime.messages enable row level security;
      create function realtime.topic() returns text language sql stable as $$
        select current_setting('realtime.topic', true)
      $$;
    `);
    const directory = "supabase/migrations";
    for (const migration of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
      await db.exec(await readFile(`${directory}/${migration}`, "utf8"));
    }
    await db.query("insert into auth.users values ($1),($2)", [alice, bob]);
    await db.query("insert into public.profiles(user_id) values ($1)", [alice]);
    await db.query("insert into public.social_preferences(user_id,competition_enabled) values ($1,true)", [alice]);
    await db.query("insert into public.pet_progress(user_id) values ($1)", [alice]);
    const historicalId = id(20);
    await db.query("insert into public.study_logs(id,user_id,subject,topic,study_seconds,minutes) values ($1,$2,$3,$4,3600,60)", [historicalId, alice, lesson.subject, lesson.topic]);
    const asUser = async (user: string) => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
      await db.exec("set role authenticated");
    };
    const denied = { code: "42501" };
    await asUser(alice);
    await assert.rejects(db.query("update public.pet_progress set level=999, experience=9999 where user_id=$1", [alice]), denied);
    await assert.rejects(db.query("delete from public.pet_progress where user_id=$1", [alice]), denied);
    await assert.rejects(db.query("update public.study_logs set study_seconds=7200 where id=$1", [historicalId]), denied);
    await assert.rejects(db.query("insert into public.study_logs(user_id,subject,minutes) values ($1,$2,120)", [alice, lesson.subject]), denied);
    await assert.rejects(db.query("select public.award_study_points($1)", [historicalId]), denied);
    await assert.rejects(db.query("update public.study_timers set elapsed_ms=7200000"), denied);
    await assert.rejects(db.query("select public.store_reflection_review($1,$2,$3,$4)", [alice, reviewId, lesson, review]), denied);
    await assert.rejects(db.query("select public.save_timed_reflection_internal($1)", [{ ...lesson, id: id(6) }]), denied);
    const save = async (logId: string, payload: Record<string, unknown> = {}) => (await db.query<{ result: { experienceGained: number; timeExperience: number; assessment: unknown } }>(
      "select public.save_lesson_reflection($1) as result",
      [{ ...lesson, id: logId, responseSource: "openai", assessment: review, ...payload }],
    )).rows[0].result;
    assert.deepEqual(await save(id(6)), { experienceGained: 10, timeExperience: 0, assessment: null, level: 2, experience: 45, levelsGained: 0 });
    assert.equal((await save(id(6))).experienceGained, 0);
    await assert.rejects(db.query("update public.pet_progress set pet_species='cloud' where user_id=$1", [alice]), denied);
    await db.query("select public.save_pet_species('cloud')");
    await assert.rejects(db.query("select public.save_pet_species('invalid')"), { code: "22023" });
    assert.equal((await db.query<{ pet_species: string }>("select pet_species from public.pet_progress where user_id=$1", [alice])).rows[0].pet_species, "cloud");
    await assert.rejects(db.query("select public.reserve_reflection_call($1)", [id(30)]), denied);
    await assert.rejects(db.query("select public.reserve_trial_reflection_call($1,$2)", [alice,id(30)]), denied);
    await db.exec("set role service_role");
    await db.query("select public.store_reflection_review($1,$2,$3,$4)", [alice, reviewId, lesson, review]);
    await asUser(bob);
    assert.equal((await save(id(7), { reviewRequestId: reviewId })).experienceGained, 10);
    await asUser(alice);
    assert.equal((await save(id(8), { reviewRequestId: reviewId, body: "別の文章" })).experienceGained, 10);
    const credited = await save(id(9), { topic: `${lesson.topic}　`, reviewRequestId: reviewId, assessment: { ...review, accuracy: "uncertain" } });
    assert.equal(credited.experienceGained, 35);
    assert.deepEqual(credited.assessment, review);
    assert.equal((await save(id(9), { reviewRequestId: reviewId })).experienceGained, 0);
    assert.equal((await save(id(10), { reviewRequestId: reviewId })).experienceGained, 0);
    await db.query("delete from public.study_logs where id=$1", [id(6)]);
    assert.equal((await save(historicalId)).experienceGained, 0);
    assert.equal((await db.query("select 1 from public.study_logs where id=$1 and saved", [historicalId])).rows.length, 1);

    type TimerResult = { timer?: { id: string; version: number; status: string; subject: string; topic: string } | null; log?: { study_seconds: number; minutes: number; server_timed: boolean; subject: string; topic: string; saved: boolean } };
    const timer = async (operation: string, session: string | null = null, version: number | null = null, mode: string | null = null) => (await db.query<{ result: TimerResult }>(
      "select public.study_timer($1,$2,$3,$4,$5,$6) as result", [operation, session, version, mode, lesson.subject, lesson.topic],
    )).rows[0].result;
    assert.equal((await timer("start", freeId, null, "free")).timer?.id, freeId);
    const otherDevice = await db.query<{ result: TimerResult }>(
      "select public.study_timer_v2('start',$1,null,'pomodoro','英語','別端末の内容') as result", [id(99)],
    );
    assert.equal(otherDevice.rows[0].result.timer?.id, freeId);
    assert.equal(otherDevice.rows[0].result.timer?.subject, lesson.subject);
    assert.equal(otherDevice.rows[0].result.timer?.topic, lesson.topic);
    await asUser(bob);
    assert.equal((await db.query("select * from public.study_timers where id=$1", [freeId])).rows.length, 0);
    assert.deepEqual(await timer("finish", freeId, 0), { timer: null });
    await db.exec("reset role");
    await db.query("update public.study_timers set changed_at=clock_timestamp()-interval '5 minutes 10 seconds' where user_id=$1", [alice]);
    await asUser(alice);
    const rest = (await timer("break", freeId, 0)).timer;
    assert.equal(rest?.status, "break");
    assert.equal((await timer("resume", freeId, 0)).timer?.status, "break");
    await db.exec("reset role");
    await db.query("update public.study_timers set changed_at=clock_timestamp()-interval '5 minutes' where user_id=$1", [alice]);
    await asUser(alice);
    assert.equal((await timer("status")).timer?.id, freeId);
    const paused = (await timer("pause", freeId, rest?.version)).timer;
    const stopped = (await db.query<{ result: TimerResult }>(
      "select public.study_timer_v2('finish',$1,$2,null,'英語','別端末の内容') as result", [freeId, paused?.version],
    )).rows[0].result;
    assert.equal(stopped.log?.study_seconds, 310);
    assert.equal(stopped.log?.server_timed, true);
    assert.equal(stopped.log?.subject, lesson.subject);
    assert.equal(stopped.log?.topic, lesson.topic);
    assert.equal(stopped.log?.saved, false);
    assert.deepEqual(await timer("finish", freeId, paused?.version), stopped);
    assert.equal((await save(freeId)).timeExperience, 1);
    await timer("start", pomodoroId, null, "pomodoro");
    await db.exec("reset role");
    await db.query("update public.study_timers set changed_at=clock_timestamp()-interval '31 minutes' where user_id=$1", [alice]);
    await asUser(alice);
    assert.equal((await timer("finish", pomodoroId, 0)).log?.study_seconds, 1560);
    assert.deepEqual((await db.query("select points from public.pet_progress where user_id=$1", [alice])).rows, [{ points: 31 }]);
    const ranking = await db.query<{ minutes: number }>("select (public.get_friend_competition()->'entries'->0->>'minutes')::integer as minutes");
    assert.equal(ranking.rows[0].minutes, 31);
    await timer("start", id(21), null, "free");
    await db.exec("reset role");
    await db.query("update public.study_timers set changed_at=clock_timestamp()-interval '24 hours' where user_id=$1", [alice]);
    await asUser(alice);
    assert.equal((await timer("finish", id(21), 0)).log?.study_seconds, 7200);
    await db.query("delete from public.study_logs where id=$1 and not saved", [pomodoroId]);
    assert.equal((await db.query("select id from public.study_logs where id=$1", [pomodoroId])).rows.length, 0);
    await db.exec("set role service_role");
    const reserve = async (request: number) => (await db.query<{ result: string }>(
      "select public.reserve_trial_reflection_call($1,$2) as result", [alice,id(request)],
    )).rows[0].result;
    for (const request of [30,31,32,33]) assert.equal(await reserve(request), "allowed");
    assert.equal(await reserve(34), "daily_limit");
    assert.equal(await reserve(30), "duplicate");
    await db.exec("reset role");
    await db.exec("insert into public.reflection_api_usage(request_id) select gen_random_uuid() from generate_series(1,1246)");
    await db.exec("set role service_role");
    assert.equal(await reserve(35), "monthly_limit");

    await db.exec("reset role");
    const budget = studyCosmetics.reduce((total, item) => total + item.price, 0);
    await db.query("update public.pet_progress set points=$1 where user_id=$2", [budget, alice]);
    await asUser(alice);
    for (const item of studyCosmetics) {
      const balance = await db.query<{ balance: number }>("select public.purchase_study_cosmetic($1) as balance", [item.id]);
      assert.ok(balance.rows[0].balance >= 0);
      if (item.category !== "room") await db.query("select public.equip_study_cosmetic($1,$2)", [item.category,item.id]);
    }
    const inventory = (await db.query<{points: number; owned_cosmetics: string[]}>("select points, owned_cosmetics from public.pet_progress where user_id=$1",[alice])).rows[0];
    assert.equal(inventory.points,0);
    assert.deepEqual(inventory.owned_cosmetics,studyCosmetics.map(item => item.id));
    await assert.rejects(db.query("select public.purchase_study_cosmetic('room-coast')"), /already owned/);
  } finally {
    await db.close();
  }
});
