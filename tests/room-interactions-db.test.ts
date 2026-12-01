import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("voice migration recovers from out-of-order SQL and preserves membership, opt-in and block checks", async () => {
  const db = new PGlite();
  const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  const [alice, bob, outsider, room, anotherRoom, aSession, bSession, otherSession] = Array.from({ length: 8 }, (_, i) => id(i + 1));
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.profiles(user_id uuid primary key, share_presence boolean);
      create table public.rooms(id uuid primary key, active boolean default true);
      create table public.room_members(room_id uuid, user_id uuid, updated_at timestamptz default now());
      create table public.user_blocks(blocker_id uuid, blocked_user_id uuid);
      create table public.friend_connections(
        requester uuid, recipient uuid, status text default 'pending',
        created_at timestamptz default now(), updated_at timestamptz default now()
      );
      create unique index friend_pair on public.friend_connections(least(requester, recipient), greatest(requester, recipient));
    `);
    const voice = await readFile("supabase/migrations/20261201000001_room_voice.sql", "utf8");
    const orderedSignals = await readFile("supabase/migrations/20261201000002_order_room_voice_signals.sql", "utf8");
    await db.exec(await readFile("supabase/migrations/20261201000000_room_friend_requests.sql", "utf8"));
    await db.exec(orderedSignals);
    const { rows: [partial] } = await db.query<{ missing_helper: boolean; anon_send: boolean }>(
      "select to_regprocedure('public.room_voice_allowed(uuid,uuid)') is null as missing_helper, has_function_privilege('anon', 'public.room_voice_send(uuid,uuid,uuid,text,text)', 'execute') as anon_send",
    );
    assert.deepEqual(partial, { missing_helper: true, anon_send: false });
    await db.exec(voice);
    await db.query("insert into auth.users values ($1), ($2), ($3)", [alice, bob, outsider]);
    await db.query("insert into public.profiles values ($1,true), ($2,true), ($3,true)", [alice, bob, outsider]);
    await db.query("insert into public.rooms(id) values ($1), ($2)", [room, anotherRoom]);
    await db.query("insert into public.room_members(room_id, user_id) values ($1,$2), ($1,$3), ($4,$5)", [room, alice, bob, anotherRoom, outsider]);
    const login = (user: string) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    const request = (target: string) => db.query<{ result: string }>("select public.request_room_friend($1, $2) as result", [room, target]);
    const sync = async (session: string, start = false, roomId = room) => (await db.query<{ result: { peers: string[]; signals: { sender: string }[] } }>(
      "select public.room_voice_sync($1, $2, $3, 0) as result", [roomId, session, start],
    )).rows[0].result;
    const send = (session: string, peer: string) => db.query("select public.room_voice_send($1, $2, $3, 'offer', 'test-sdp')", [room, session, peer]);
    await db.exec("set role authenticated");
    await login(alice);
    assert.equal((await request(bob)).rows[0].result, "requested");
    assert.equal((await request(bob)).rows[0].result, "existing");
    await assert.rejects(request(outsider), /Room member unavailable/);
    assert.deepEqual(await sync(aSession, true), { peers: [], signals: [] });
    await assert.rejects(send(aSession, bSession), /Voice peer unavailable/);
    await login(outsider);
    await assert.rejects(sync(otherSession, true), /Room membership required/);
    await sync(otherSession, true, anotherRoom);
    await login(bob);
    assert.deepEqual((await sync(bSession, true)).peers, [aSession]);
    await db.exec("reset role");
    await db.exec(voice);
    await db.exec("set role authenticated");
    assert.deepEqual((await sync(bSession)).peers, [aSession]);
    await db.transaction(async (tx) => {
      await tx.query("select public.room_voice_send($1, $2, $3, 'offer', 'test-sdp')", [room, bSession, aSession]);
      const { rows } = await tx.query<{ held: boolean }>(`select exists (
        select 1 from pg_locks where pid = pg_backend_pid() and locktype = 'advisory' and granted
        and classid::bigint = (hashtextextended($1, 20261202) >> 32) & 4294967295
        and objid::bigint = hashtextextended($1, 20261202) & 4294967295
      ) as held`, [aSession]);
      assert.equal(rows[0].held, true);
    });
    await send(bSession, aSession);
    await login(alice);
    const received = (await sync(aSession)).signals;
    assert.equal(received.length, 1);
    assert.equal(received[0].sender, bSession);
    await assert.rejects(db.query("select * from public.room_voice_signals"), /permission denied/);

    await db.exec("reset role");
    await db.query("insert into public.user_blocks values ($1, $2)", [alice, bob]);
    await db.exec("set role authenticated");
    assert.deepEqual(await sync(aSession), { peers: [], signals: [] });
    await assert.rejects(send(aSession, bSession), /Voice peer unavailable/);
    await assert.rejects(request(bob), /Room member unavailable/);
    await db.query("select public.room_voice_leave($1)", [aSession]);
    await assert.rejects(sync(aSession), /Voice session ended/);
  } finally { await db.close(); }
});
