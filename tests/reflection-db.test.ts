import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { calculatePetGrowth, normalizePetProgress, type ReflectionAssessment } from "../packages/study-core/src/index";

test("Postgres: quota isolation, caps, atomic save and idempotent XP", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon;
      grant execute on function auth.uid() to authenticated, anon;
      create table public.study_logs(
        id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
        subject text not null, topic text not null, body text not null default '' check(char_length(body)<=700),
        feedback text not null default '', saved boolean not null default false,
        minutes integer not null default 0, study_seconds integer not null default 0,
        reward_points_awarded boolean not null default true,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now()
      );
      create table public.pet_progress(
        user_id uuid primary key references auth.users(id) on delete cascade,
        level integer not null default 2, experience integer not null default 35,
        points integer not null default 0, pet_species text not null default 'sprout',
        updated_at timestamptz not null default now()
      );
    `);
    const owner = randomUUID(), other = randomUUID();
    const oldLog = randomUUID();
    await db.query("insert into auth.users values ($1),($2)", [owner, other]);
    await db.query("insert into study_logs(id,user_id,subject,topic,body,saved) values($1,$2,'数学','前の記録','前から保存されていた説明',true)", [oldLog, owner]);
    await db.exec(await readFile("supabase/migrations/20261026000000_ai_reflection.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/20261026000001_reflection_quality.sql", "utf8"));
    const login = async (id: string) => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec("set role authenticated");
    };
    await login(owner);
    const reserve = async (id = randomUUID()) => (await db.query<{ status: string }>("select reserve_reflection_call($1) as status", [id])).rows[0].status;
    const firstRequest = randomUUID();
    assert.deepEqual(await Promise.all([reserve(firstRequest), reserve(firstRequest)]), ["allowed", "duplicate"]);
    assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => reserve())), [...Array(19).fill("allowed"), "daily_limit"]);
    await assert.rejects(db.exec("select * from reflection_api_usage"), /permission denied/);
    await assert.rejects(db.exec("delete from reflection_api_usage"), /permission denied/);

    const logId = randomUUID();
    const draft = { id: logId, subject: "数学", topic: "比例", body: "例えばxが2倍ならyも2倍。だから比例の関係です。", reaction: "説明してくれたね。", question: "具体的には？", answer: "xが1ならyが3、xが2ならyが6です。", feedback: "数の例でつながりが伝わるね。", responseSource: "openai" };
    const save = async (value: typeof draft & { assessment?: ReflectionAssessment } = draft) => (await db.query<{ result: { level: number; experience: number; experienceGained: number } }>("select save_lesson_reflection($1::jsonb) as result", [JSON.stringify(value)])).rows[0].result;
    const expected = calculatePetGrowth(normalizePetProgress(undefined), `${draft.body}\n${draft.answer}`);
    const saved = await save();
    assert.equal(saved.experienceGained, expected.experienceGained);
    assert.equal(saved.experience, expected.progress.experience);
    const retry = await save();
    assert.equal(retry.experienceGained, 0);
    assert.equal(retry.experience, saved.experience);
    const oldSaved = await save({ ...draft, id: oldLog });
    assert.equal(oldSaved.experienceGained, 0);
    await assert.rejects(save({ ...draft, id: randomUUID(), answer: "あ".repeat(701) }));
    const invalidLogId = randomUUID();
    await assert.rejects(save({ ...draft, id: invalidLogId, reaction: "あ".repeat(201) }));
    await db.exec("reset role");
    assert.equal((await db.query("select id from study_logs where id=$1", [invalidLogId])).rows.length, 0);
    await login(owner);
    await login(other);
    await assert.rejects(save(), /Not permitted/);
    assert.equal(await reserve(), "allowed");

    await db.exec("reset role");
    const rows = await db.query<{ answer: string; feedback: string; minutes: number }>("select answer,feedback,minutes from study_logs where id=$1", [logId]);
    assert.equal(rows.rows[0].answer, draft.answer);
    assert.equal(rows.rows[0].feedback, draft.feedback);
    assert.equal(rows.rows[0].minutes, 0);
    assert.equal((await db.query("select * from reflection_xp_awards")).rows.length, 2);
    await login(owner);
    assert.equal((await db.query<{ version: number }>("select reflection_quality_version() as version")).rows[0].version, 1);
    for (const [accuracy, specificity, expectedXP] of [
      ["supported", "concrete", 35], ["supported", "partial", 30], ["supported", "vague", 25],
      ["needs_review", "concrete", 10], ["uncertain", "concrete", 10],
    ] as const) {
      const assessment: ReflectionAssessment = { accuracy, specificity, accuracyReason: "内容に基づく理由", specificityReason: "具体性の理由" };
      const sample = { ...draft, id: randomUUID(), assessment };
      assert.equal((await save(sample)).experienceGained, expectedXP);
      assert.equal((await save(sample)).experienceGained, 0);
    }
    const invalidAssessmentId = randomUUID();
    await assert.rejects(save({ ...draft, id: invalidAssessmentId, assessment: { accuracy: "supported", specificity: "concrete", accuracyReason: "", specificityReason: "理由" } }));
    await db.exec("reset role");
    assert.equal((await db.query("select id from study_logs where id=$1", [invalidAssessmentId])).rows.length, 0);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
    // Reserve up to one slot below the shared cap, then race two callers.
    await db.exec("insert into reflection_api_usage(request_id) select gen_random_uuid() from generate_series(1,478)");
    assert.deepEqual(await Promise.all([reserve(), reserve()]), ["allowed", "monthly_limit"]);
    await db.query("delete from auth.users where id=$1", [owner]);
    assert.equal((await db.query<{ count: number }>("select count(*)::int as count from reflection_api_usage")).rows[0].count, 500);
    await login(other);
    assert.equal(await reserve(), "monthly_limit");
    await db.exec("reset role; set role anon");
    await assert.rejects(reserve(), /permission denied/);
  } finally { await db.close(); }
});
