import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Postgres: mutual friends, opt-in presence/ranking, private invitations, blocks, atomic time XP", async () => {
  const db = new PGlite();
  const ids = [1,2,3].map(n => `00000000-0000-0000-0000-00000000000${n}`);
  const roomId = "10000000-0000-0000-0000-000000000001";
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
      create table profiles(user_id uuid primary key references auth.users(id) on delete cascade,nickname text,share_presence boolean default true);
      create table user_blocks(blocker_id uuid references auth.users(id) on delete cascade,blocked_user_id uuid references auth.users(id) on delete cascade,primary key(blocker_id,blocked_user_id));
      create table rooms(id uuid primary key,owner_id uuid,name text,capacity integer,visibility text,active boolean default true,invite_expires_at timestamptz);
      create table room_members(room_id uuid,user_id uuid,nickname text,seat_id text,is_studying boolean default false,updated_at timestamptz default now(),primary key(room_id,user_id),unique(room_id,seat_id));
      create function public.can_share_presence() returns boolean language sql stable as $$ select coalesce((select share_presence from public.profiles where user_id=auth.uid()),false) $$;
      create function public.is_room_member(target uuid) returns boolean language sql stable as $$ select exists(select 1 from public.room_members where room_id=target and user_id=auth.uid()) $$;
      create table study_logs(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,subject text,topic text,body text not null default '',feedback text default '',saved boolean default false,minutes integer default 0,study_seconds integer default 0,reward_points_awarded boolean default true,created_at timestamptz default now(),updated_at timestamptz default now());
      create table pet_progress(user_id uuid primary key references auth.users(id) on delete cascade,level integer default 2,experience integer default 35,updated_at timestamptz default now());
    `);
    for (const [i, id] of ids.entries()) {
      await db.query("insert into auth.users values($1)", [id]);
      await db.query("insert into profiles(user_id,nickname) values($1,$2)", [id, `友達${i}`]);
    }
    await db.query("insert into rooms values($1,$2,'private room',4,'invite',true,now()+interval '7 days')", [roomId,ids[0]]);
    const legacyId="20000000-0000-0000-0000-000000000099";
    await db.query("insert into study_logs(id,user_id,subject,topic,body,saved,study_seconds,created_at) values($1,$2,'数学','昔の学び','前に保存した説明',true,9000,'2000-01-01')",[legacyId,ids[0]]);
    for (const migration of ["20261026000000_ai_reflection.sql","20261026000001_reflection_quality.sql","20261119000000_time_experience.sql","20261119000001_friends_competition.sql"]) await db.exec(await readFile(`supabase/migrations/${migration}`,"utf8"));
    const login = async (i: number) => { await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids[i]]); await db.exec("set role authenticated"); };
    const action = async (name: string, target: string | null = null, code: string | null = null, room: string | null = null, presence: boolean | null = null, competition: boolean | null = null) => (await db.query<{ result: Record<string,string> }>("select friend_action($1,$2::uuid,$3,$4::uuid,$5,$6) as result",[name,target,code,room,presence,competition])).rows[0].result;
    type Dashboard = { preferences: { presence: boolean; competition: boolean }; friends: { id: string; inRoom: boolean | null; studying: boolean | null }[]; requests: unknown[]; invitations: { id: string }[] };
    const dashboard = async () => (await db.query<{ result: Dashboard }>("select get_friend_dashboard() as result")).rows[0].result;
    type Rank = { entries: { id: string; minutes: number; experience: number; growthRate: number; timeRank: number }[] };
    const ranks = async () => (await db.query<{ result: Rank }>("select get_friend_competition() as result")).rows[0].result;
    await login(0);
    const legacy=(await db.query<{ result: { experienceGained: number } }>("select save_lesson_reflection($1::jsonb) as result",[JSON.stringify({id:legacyId,subject:"数学",topic:"昔の学び",body:"書き直した説明",responseSource:"manual"})])).rows[0].result;
    assert.equal(legacy.experienceGained,0);
    assert.deepEqual((await dashboard()).preferences,{presence:false,competition:false});
    const code = (await action("code")).code;
    await login(1); await action("request",null,code);
    assert.equal((await dashboard()).friends.length,0);
    await login(2); assert.equal((await dashboard()).requests.length,0);
    await assert.rejects(action("accept",ids[1]),/Request unavailable/);
    await assert.rejects(action("invite",ids[0],null,roomId),/Friend unavailable/);
    await login(0); await action("accept",ids[1]);
    assert.equal((await dashboard()).friends[0].inRoom,null);
    await db.exec("reset role");
    await db.query("insert into room_members(room_id,user_id,nickname,seat_id,is_studying) values($1,$2,'friend','席 A1',true)",[roomId,ids[1]]);
    await login(1); await action("preferences",null,null,null,true,false);
    await login(0); assert.equal((await dashboard()).friends[0].studying,true);
    await db.exec("reset role"); await db.query("update profiles set share_presence=false where user_id=$1",[ids[1]]);
    await login(0); assert.equal((await dashboard()).friends[0].inRoom,null);
    await action("invite",ids[1],null,roomId);
    await login(1); const invitation=(await dashboard()).invitations[0].id;
    await assert.rejects(db.query("select * from join_friend_room($1,'席 A2')",[invitation]),/Presence sharing is disabled/);
    await db.exec("reset role"); await db.query("update profiles set share_presence=true where user_id=$1",[ids[1]]);
    await login(2); await assert.rejects(db.query("select * from join_friend_room($1,'席 A2')",[invitation]),/Invitation unavailable/);
    await login(1); assert.equal((await db.query("select * from join_friend_room($1,'席 A2')",[invitation])).rows.length,1);
    await login(0); await action("preferences",null,null,null,false,true);
    assert.equal((await ranks()).entries.length,1);
    await login(2); await action("preferences",null,null,null,false,true);
    assert.equal((await ranks()).entries.length,1); // unrelated consenting users remain private
    await login(1); await action("preferences",null,null,null,true,true);
    assert.equal((await ranks()).entries.length,2);
    assert.ok((await ranks()).entries.every(row=>row.timeRank===1));

    const logId="20000000-0000-0000-0000-000000000001";
    await db.exec("reset role"); await db.query("insert into study_logs(id,user_id,subject,topic,study_seconds,minutes) values($1,$2,'数学','比例',1500,25)",[logId,ids[1]]);
    await login(1);
    const payload=JSON.stringify({id:logId,subject:"数学",topic:"比例",body:"比例を説明しました",responseSource:"manual",studySeconds:86400});
    const save=async()=> (await db.query<{ result: { experienceGained: number; timeExperience: number } }>("select save_lesson_reflection($1::jsonb) as result",[payload])).rows[0].result;
    assert.deepEqual((await Promise.all([save(),save()])).map(result=>result.experienceGained),[15,0]); // server's 25 minutes, not forged 24h
    assert.equal((await save()).experienceGained,0);
    assert.equal((await save()).timeExperience,0);
    await assert.rejects(db.exec("select * from reflection_xp_awards"),/permission denied/);
    await assert.rejects(db.query("select save_reflection_content_v1($1::jsonb)",[payload]),/permission denied/);
    const rank=(await ranks()).entries.find(row=>row.id===ids[1])!;
    assert.equal(rank.minutes,25); assert.equal(rank.experience,15); assert.equal(rank.growthRate,11.1);
    await action("preferences",null,null,null,true,false);
    assert.equal((await ranks()).entries.length,0);
    await login(0);assert.equal((await ranks()).entries.length,1);
    await login(1);await action("preferences",null,null,null,true,true);
    await login(0); await assert.rejects(db.query("select save_lesson_reflection($1::jsonb)",[payload]),/Not permitted/);
    await action("block",ids[1]);
    assert.equal((await dashboard()).friends.length,0); assert.equal((await ranks()).entries.length,1);
    await login(1); assert.equal((await dashboard()).invitations.length,0);
    await assert.rejects(db.query("select * from join_friend_room($1,'席 A2')",[invitation]),/Invitation unavailable/);
    for (const table of ["social_preferences","friend_connections","friend_codes","friend_room_invitations"]) await assert.rejects(db.exec(`select * from ${table}`),/permission denied/);
    await db.exec("reset role;set role anon");await assert.rejects(db.exec("select get_friend_dashboard()"),/permission denied/);
  } finally { await db.close(); }
});
