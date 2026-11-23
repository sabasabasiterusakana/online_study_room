import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("invite rooms: create, join with two users, occupied seat and expiry", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table profiles(user_id uuid primary key, nickname text);
      create function public.can_share_presence() returns boolean language sql as $$ select true $$;
      create table rooms(id uuid primary key, owner_id uuid, name text, visibility text, capacity integer, invite_code_digest text, invite_expires_at timestamptz, active boolean default true);
      create table room_members(room_id uuid, user_id uuid, nickname text, seat_id text, updated_at timestamptz default now(), primary key(room_id,user_id), unique(room_id,seat_id));
      insert into profiles values ('00000000-0000-0000-0000-000000000001','ひとりめ'), ('00000000-0000-0000-0000-000000000002','ふたりめ');
    `);
    const migration = await readFile("supabase/migrations/20261017000003_invite_rooms.sql", "utf8");
    await db.exec(migration.slice(migration.indexOf("create or replace function public.create_invite_room"), migration.indexOf("create or replace function public.move_room_seat")));
    const login = (user: number) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [`00000000-0000-0000-0000-00000000000${user}`]);
    await login(1);
    const room = (await db.query<{ invite_code: string }>("select * from create_invite_room('友達の部屋')")).rows[0];
    await db.query("select * from join_invite_room($1,'A1')", [room.invite_code]);
    await login(2);
    await assert.rejects(db.query("select * from join_invite_room($1,'A1')", [room.invite_code]), /Seat is occupied/);
    assert.equal((await db.query("select * from join_invite_room($1,'A2')", [room.invite_code])).rows.length, 1);
    await db.exec("update rooms set invite_expires_at = now() - interval '1 second'");
    await assert.rejects(db.query("select * from join_invite_room($1,'A2')", [room.invite_code]), /invalid or expired/);
  } finally { await db.close(); }
});
