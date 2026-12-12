import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("all migrations apply, and room chat and roster protect active membership, sharing and blocks", async () => {
  const db = new PGlite();
  const id = (number: number) => `00000000-0000-0000-0000-${String(number).padStart(12, "0")}`;
  const [room, anotherRoom, alice, bob, outsider, publicRoom] = [id(900), id(901), id(100), id(101), id(102), id(1)];
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create schema realtime;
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
    for (const file of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
      await db.exec(await readFile(`${directory}/${file}`, "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2), ($3)", [alice, bob, outsider]);
    await db.query("insert into public.profiles(user_id, nickname, share_presence, share_study_details) values ($1,'Alice',true,false), ($2,'Bob',true,true), ($3,'Outsider',true,false)", [alice, bob, outsider]);
    await db.query("insert into public.rooms(id, name, visibility, capacity, invite_code_digest, invite_expires_at) values ($1,'Invite','invite',4,md5('a'),now()+interval '1 day'),($2,'Other','invite',4,md5('b'),now()+interval '1 day')", [room, anotherRoom]);
    await db.query("insert into public.room_members(room_id,user_id,nickname,seat_id,subject,topic) values ($1,$2,'Alice','席 A1','英語','private'), ($1,$3,'Bob','席 A2','数学','public'), ($4,$5,'Outsider','席 A1','その他','')", [room, alice, bob, anotherRoom, outsider]);
    await db.query("insert into public.study_logs (user_id, subject, minutes) values ($1,'英語',13), ($2,'数学',17)", [alice, bob]);
    await db.query("insert into public.friend_connections(requester,recipient,status) values ($1,$2,'accepted')", [alice, bob]);
    await db.query("insert into public.social_preferences(user_id,share_friend_presence) values ($1,true)", [bob]);

    const login = (user: string) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    const read = (roomId = room) => db.query<{ id: string; body: string; author_id: string }>("select * from public.get_room_chat($1)", [roomId]);
    const roster = () => db.query<{ user_id: string; topic: string; today_study_minutes: number | null; is_studying: boolean; elapsed_minutes: number }>("select * from public.get_room_roster($1)", [room]);
    const send = (nonce: string, body = "こんにちは", roomId = room) =>
      db.query<{ message: string }>("select public.send_room_chat($1,$2,$3) as message", [roomId, nonce, body]);
    const moderate = (message: string, action: string, roomId = room) =>
      db.query("select public.moderate_room_chat($1,$2,$3)", [roomId, message, action]);
    await db.exec("set role anon");
    await assert.rejects(read(), /permission denied/);
    await assert.rejects(send(id(201)), /permission denied/);
    await db.exec("set role authenticated");
    await login(alice);
    await assert.rejects(db.query("select public.join_public_room($1,'invalid seat label')", [publicRoom]), /Invalid seat/);
    await db.query("select public.join_public_room($1,'席 A1')", [publicRoom]);
    await login(bob);
    await db.query("select public.join_public_room($1,'席 A2')", [publicRoom]);
    await assert.rejects(db.query("select public.move_room_seat($1,'S01')", [publicRoom]), /Invalid seat/);
    await assert.rejects(send(id(205), "こんにちは", publicRoom), /Room membership required/);
    assert.equal((await db.query<{ allowed: boolean }>("select public.room_voice_authorized($1) as allowed", [publicRoom])).rows[0].allowed, false);
    await assert.rejects(db.query("select public.request_room_friend($1,$2)", [publicRoom, alice]), /Room member unavailable/);
    assert.equal((await db.query("select * from public.get_room_roster($1)", [publicRoom])).rows.length, 2);
    await login(alice);
    await assert.rejects(db.query("select * from public.room_chat_messages"), /permission denied/);
    await assert.rejects(db.query("delete from public.room_chat_messages"), /permission denied/);
    await assert.rejects(send(id(201), "\n　 "), /Invalid message/);
    await assert.rejects(send(id(201), "x".repeat(301)), /Invalid message/);
    const first = (await send(id(201), " <b>plain text</b> ")).rows[0].message;
    assert.equal((await send(id(201), "<b>plain text</b>")).rows[0].message, first);
    await assert.rejects(send(id(201), "changed"), /already used/);
    assert.deepEqual((await read()).rows.map(({ body, author_id }) => [body, author_id]), [["<b>plain text</b>", alice]]);
    await assert.rejects(moderate(first, "report"), /Message unavailable/);
    const members = (await roster()).rows;
    assert.equal(members.find((member) => member.user_id === alice)?.topic, "");
    assert.equal(members.find((member) => member.user_id === alice)?.today_study_minutes, null);
    assert.equal(Number(members.find((member) => member.user_id === bob)?.today_study_minutes), 17);

    // Presence writes cannot invent study time, and a private timer stays outside the room.
    const bobPresence = async () => (await roster()).rows.find(member => member.user_id === bob);
    const friendStudying = async () => {
      await login(alice);
      const { rows } = await db.query<{ studying: boolean }>("select (public.get_friend_dashboard()->'friends'->0->>'studying')::boolean as studying");
      await login(bob);
      return rows[0].studying;
    };
    await login(bob);
    await db.query("select public.update_room_presence($1,'数学','public',true,999999)", [room]);
    const privateTimer = id(1000);
    await db.query("select public.study_timer_v2('start',$1,null,'free','英語','ひとりの学習')", [privateTimer]);
    assert.equal((await bobPresence())?.topic, "public");
    assert.equal((await bobPresence())?.is_studying, false);
    assert.equal((await bobPresence())?.elapsed_minutes, 0);
    assert.equal(await friendStudying(), false);
    await db.query("select public.study_timer_v2('finish',$1,0)", [privateTimer]);

    const sharedTimer = id(1001);
    await db.query("select public.study_timer_v2('start',$1,null,'pomodoro','理科','共有する学習',$2)", [sharedTimer, room]);
    assert.equal((await bobPresence())?.is_studying, true);
    assert.equal(await friendStudying(), true);
    await db.exec("reset role");
    await db.query("update public.study_timers set changed_at=clock_timestamp()-interval '28 minutes' where user_id=$1", [bob]);
    await db.exec("set role authenticated");
    const resting = await bobPresence();
    assert.equal(resting?.is_studying, false);
    assert.equal(await friendStudying(), false);
    assert.equal(resting?.elapsed_minutes, 25);
    assert.equal(resting?.topic, "共有する学習");
    assert.equal(Number(resting?.today_study_minutes), 42);
    await db.query("select public.study_timer_v2('pause',$1,0)", [sharedTimer]);
    assert.equal((await bobPresence())?.elapsed_minutes, 25);
    await db.query("select public.study_timer_v2('finish',$1,1)", [sharedTimer]);
    assert.equal((await bobPresence())?.elapsed_minutes, 0);
    assert.equal(Number((await bobPresence())?.today_study_minutes), 42);

    await login(outsider);
    await assert.rejects(read(), /Room membership required/);
    await assert.rejects(send(id(202)), /Room membership required/);
    await assert.rejects(moderate(first, "report", anotherRoom), /Message unavailable/);
    await login(bob);
    await moderate(first, "report");
    await moderate(first, "report");
    const bMessage = (await send(id(206), "同じ部屋")).rows[0].message;
    await moderate(first, "block");
    assert.equal((await read()).rows.some((message) => message.id === first), false);
    await login(alice);
    assert.equal((await read()).rows.some((message) => message.id === bMessage), false);
    for (const key of [207, 208, 209, 210, 211]) await send(id(key));
    await assert.rejects(send(id(212)), /Chat rate limit/);
    assert.equal((await send(id(201), "<b>plain text</b>")).rows[0].message, first);

    await db.exec("reset role");
    const reports = (await db.query<{ details: string }>("select details from public.room_reports where chat_message_id = $1", [first])).rows;
    assert.deepEqual(reports, [{ details: "チャットの通報：<b>plain text</b>" }]);
    await db.query("update public.room_chat_messages set created_at = now() - interval '25 hours' where id = $1", [first]);
    await db.query("update public.room_members set updated_at = now() - interval '3 minutes' where user_id = $1", [bob]);
    await db.exec("set role authenticated");
    await login(bob);
    await assert.rejects(read(), /Room membership required/);
    await assert.rejects(roster(), /Room membership required/);
    assert.equal((await db.query<{ allowed: boolean }>("select public.can_access_room_presence_topic('room:' || $1) as allowed", [room])).rows[0].allowed, false);
    await db.query("select public.update_room_presence($1,'数学','',false,0)", [room]);
    assert.equal((await roster()).rows.some((member) => member.user_id === bob), true);
    await db.exec("reset role");
    await db.query("delete from public.room_members where room_id=$1 and user_id=$2", [room,bob]);
    await db.exec("set role authenticated");
    await db.query("select public.update_room_presence($1,'数学','',false,0)", [room]);
    assert.equal((await roster()).rows.some((member) => member.user_id === bob), true);
    await login(alice);
    assert.equal((await read()).rows.some((message) => message.id === first), false);
    await db.exec("reset role");
    await db.query("update public.profiles set share_presence = false where user_id = $1", [alice]);
    assert.equal((await db.query("select 1 from public.room_members where user_id = $1", [alice])).rows.length, 0);
    await db.exec("set role authenticated");
    await assert.rejects(read(), /Room membership required/);
    await db.exec("reset role");
    const reportId = (await db.query<{ id: string }>("select id from public.room_reports where chat_message_id=$1", [first])).rows[0].id;
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select public.suspend_reported_room_user($1,true)", [reportId]), /permission denied/);
    await db.exec("set role service_role");
    await db.query("select public.suspend_reported_room_user($1,true)", [reportId]);
    await db.exec("reset role");
    await db.query("update public.profiles set share_presence=true where user_id=$1", [alice]);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select public.join_public_room($1,'席 B1')", [publicRoom]), /Room access suspended/);
    await db.exec("reset role");
    await db.query("delete from auth.users where id in ($1,$2)", [alice,bob]);
    assert.deepEqual((await db.query("select reporter_id,reported_user_id from public.room_reports where id=$1", [reportId])).rows, [{ reporter_id: null, reported_user_id: null }]);
  } finally { await db.close(); }
});
