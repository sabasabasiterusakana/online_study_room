import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("presence and study details require opt-in for new profiles and keep existing choices", async () => {
  const db = new PGlite();
  const existing = "00000000-0000-0000-0000-000000000001";
  const newcomer = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.profiles(user_id uuid primary key);
    `);
    const original = await readFile("supabase/migrations/20261017000000_profile_privacy_preferences.sql", "utf8");
    await db.exec(original.slice(original.indexOf("alter table public.profiles"), original.indexOf("create or replace function public.join_public_room")));
    await db.query("insert into public.profiles(user_id) values ($1)", [existing]);
    await db.exec(await readFile("supabase/migrations/20261129000001_presence_sharing_defaults.sql", "utf8"));
    await db.query("insert into public.profiles(user_id) values ($1)", [newcomer]);

    const columns = (await db.query("select share_presence, share_study_details from public.profiles order by user_id")).rows;
    assert.deepEqual(columns, [
      { share_presence: true, share_study_details: true },
      { share_presence: false, share_study_details: false },
    ]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [newcomer]);
    const canShare = async () => (await db.query<{ allowed: boolean }>(
      "select public.can_share_presence() as allowed",
    )).rows[0].allowed;
    assert.equal(await canShare(), false);
    await db.query("update public.profiles set share_presence = true where user_id = $1", [newcomer]);
    assert.equal(await canShare(), true);
    assert.deepEqual((await db.query("select share_study_details from public.profiles where user_id = $1", [newcomer])).rows, [
      { share_study_details: false },
    ]);
  } finally {
    await db.close();
  }
});
