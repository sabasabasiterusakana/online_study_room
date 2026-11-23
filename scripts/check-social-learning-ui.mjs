// Local, synthetic UI data only. All Supabase fetches are intercepted before navigation.
// No real account is used, and no learning text is sent to an AI provider.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";

const env = await readFile(".env.local", "utf8");
const projectUrl = env.match(/NEXT_PUBLIC_SUPABASE_URL\s*=\s*["']?([^\s"']+)/)?.[1];
if (!projectUrl) throw new Error("A configured local Supabase URL is required for fixture interception.");
const projectHost = new URL(projectUrl).hostname;
const pages = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const ws = new WebSocket(pages.find(page => page.type === "page").webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", ({ data }) => { const message = JSON.parse(data), waiter = pending.get(message.id); if (!waiter) return; pending.delete(message.id); message.error ? waiter.reject(message.error) : waiter.resolve(message.result); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); ws.send(JSON.stringify({ id: next, method, params })); });
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(expression) { for (let n = 0; n < 100; n++) { if (await evaluate(expression)) return; await delay(100); } throw new Error(`Timed out: ${expression}`); }
async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await delay(150); }
const lobbyOnly = process.argv.includes("--lobby");
const output = lobbyOnly ? "docs/design/screenshots/2026-11-19/study-redesign" : "docs/design/screenshots/2026-11-19/friends-redesign";
async function capture(name) {
  await delay(600);
  const height = await evaluate("document.querySelector('[role=dialog]') ? innerHeight : document.documentElement.scrollHeight");
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: await evaluate("innerWidth"), height, scale: 1 } });
  await writeFile(`${output}/${name}.png`, Buffer.from(shot.data, "base64"));
}

// Runs in an isolated, unsigned-in browser with a deliberately fake session.
function installFixtures(host) {
  const userId = "00000000-0000-0000-0000-000000000001";
  const user = { id: userId, aud: "authenticated", role: "authenticated", email: "fixture@example.invalid", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: expiry, iat: expiry - 3600 }))}.fixture`;
  const session = { access_token: jwt, refresh_token: "fixture-only", expires_at: expiry, expires_in: 3600, token_type: "bearer", user };
  document.cookie = `sb-${host.split(".")[0]}-auth-token=base64-${btoa(JSON.stringify(session)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")}; path=/; SameSite=Lax`;
  const now = new Date().toISOString();
  const subjects = ["数学", "英語", "理科", "国語", "社会", "その他"];
  const logs = subjects.map((subject, n) => ({ id: `20000000-0000-0000-0000-00000000000${n}`, user_id: userId, subject, topic: "画面確認用の学習", body: n === 0 ? "" : "画面確認用の説明", saved: n > 0, minutes: 25, study_seconds: 1500, created_at: now, reward_points_awarded: true }));
  const dashboard = {
    preferences: { presence: false, competition: false },
    friends: [{ id: "00000000-0000-0000-0000-000000000002", nickname: "画面確認用・ふたば", inRoom: true, studying: true }, { id: "00000000-0000-0000-0000-000000000003", nickname: "画面確認用・こもれび", inRoom: null, studying: null }],
    requests: [{ id: "00000000-0000-0000-0000-000000000004", nickname: "画面確認用・はる", incoming: true }],
    invitations: [{ id: "30000000-0000-0000-0000-000000000001", nickname: "画面確認用・ふたば", roomName: "画面確認用の部屋", expiresAt: now }],
  };
  const entries = [{ id: userId, nickname: "画面確認用・あなた", minutes: 150, experience: 30, growthRate: 15, timeRank: 1, growthRank: 2 }, { id: dashboard.friends[0].id, nickname: dashboard.friends[0].nickname, minutes: 100, experience: 40, growthRate: 20, timeRank: 2, growthRank: 1 }];
  window.__fixtureActions = [];
  window.__socialFailure = false;
  window.__editFailure = false;
  window.__editWrites = [];
  window.__blockGoalStorage = sessionStorage.getItem("review-block-goal") === "1";
  const originalGetItem = Storage.prototype.getItem;
  Storage.prototype.getItem = function(key) {
    if (window.__blockGoalStorage && key.startsWith("manabi-weekly-goal")) throw new DOMException("Fixture storage blocked", "SecurityError");
    return originalGetItem.call(this,key);
  };
  window.__fixturePreferences = dashboard.preferences;
  window.__friendDashboard = dashboard;
  window.__inviteFailure = false;
  window.__inviteCalls = [];
  const original = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    if (url.pathname === "/api/account") return Response.json({ enabled: false });
    if (url.pathname === "/api/moderation/reports") return Response.json({ reports: [{ id: "fixture-report", reporter_id: userId, reported_user_id: dashboard.friends[0].id, room_id: "10000000-0000-0000-0000-000000000001", category: "other", details: "画面確認用の通報。実際の通報ではありません。", status: "new", created_at: now }] });
    if (url.pathname.startsWith("/api/")) return Response.json({ error: "fixture_only", available: false }, { status: 503 });
    if (url.hostname !== host) return original(input, init);
    if (url.pathname.startsWith("/auth/")) return Response.json(user);
    const name = url.pathname.split("/").at(-1);
    const body = init.body ? JSON.parse(init.body) : {};
    if (name === "get_friend_dashboard") return window.__socialFailure ? Response.json({ code: "PGRST202", message: "Missing fixture function" }, { status: 404 }) : Response.json(dashboard);
    if (name === "study_logs" && (init.method ?? "GET").toUpperCase() !== "GET") {
      window.__editWrites.push(body);
      return window.__editFailure ? Response.json({code:"FIXTURE_OFFLINE",message:"Fixture save failure"},{status:400}) : Response.json({});
    }
    if (name === "get_friend_competition") return Response.json({ weekStart: now, entries: dashboard.preferences.competition ? entries : [] });
    if (name === "friend_action") {
      window.__fixtureActions.push(body);
      if (body.p_action === "preferences") { dashboard.preferences.presence = body.p_presence; dashboard.preferences.competition = body.p_competition; }
      if (body.p_action === "accept") dashboard.requests = [];
      return Response.json(body.p_action === "code" ? { code: "ABCDEF123456ABCDEF123456" } : {});
    }
    if (name === "create_invite_room") return Response.json([{ room_id: "10000000-0000-0000-0000-000000000001", invite_code: "ABCDEF123456ABCDEF123456", room_name: "画面確認用の部屋" }]);
    if (name === "join_invite_room") {
      window.__inviteCalls.push(body);
      if (window.__inviteFailure) return Response.json({ message: "Invalid invite code" }, { status: 400 });
      if (body.requested_seat === "席 A1") return Response.json({ message: "Seat is occupied" }, { status: 400 });
      return Response.json([{ room_id: "10000000-0000-0000-0000-000000000001", room_name: "画面確認用の部屋", capacity: 4 }]);
    }
    if (name === "save_lesson_reflection") return Response.json({level:2,experience:50,experienceGained:15,levelsGained:0,timeExperience:5});
    if (url.pathname.includes("/rpc/")) return Response.json(name === "reflection_quality_version" || name === "reflection_time_version" ? 1 : []);
    if ((init.method ?? "GET").toUpperCase() !== "GET") return Response.json({});
    if (name === "profiles") return Response.json([{ user_id: userId, nickname: "画面確認用・あなた", share_presence: sessionStorage.getItem("lobby-presence-disabled") !== "1", share_study_details: true }]);
    if (name === "study_logs") return Response.json(logs);
    if (name === "pet_progress") return Response.json([{ level: 2, experience: 35, points: 0, pet_species: "sprout" }]);
    if (name === "study_preferences") return Response.json(window.__blockGoalStorage ? [] : [{ weekly_goal_minutes: 180 }]);
    return Response.json([]);
  };
}

let scriptId;
try {
  await mkdir(output, { recursive: true });
  await send("Page.enable");
  const cookies = await send("Network.getCookies", { urls: ["http://localhost:3000/"] });
  assert.equal(cookies.cookies.some(cookie => /^sb-.*-auth-token/.test(cookie.name)), false, "Use an unsigned-in verification browser.");
  ({ identifier: scriptId } = await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${installFixtures.toString()})(${JSON.stringify(projectHost)})` }));
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  for (const width of (lobbyOnly ? [360, 390, 768, 1440] : [360, 390, 1440])) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width < 650 });
    await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
    await wait("document.querySelector('.home-reflection-card') !== null");
    if (lobbyOnly) {
      const setInput = async (selector, value) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      const layout = async () => {
        assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
        assert.deepEqual(await evaluate("[...document.querySelectorAll('.room-lobby button,.room-lobby input,.room-lobby select')].filter(e=>e.getBoundingClientRect().width>0).filter(e=>{const r=e.getBoundingClientRect();return r.height<44||r.left<0||r.right>innerWidth+1}).map(e=>e.textContent.trim())"), []);
      };
      await click(".mobile-tabs button[aria-label='勉強する']");
      await wait("document.querySelector('.room-lobby')!==null");
      await layout();
      await capture(`public-4-${width}`);
      await click(".capacity-picker button:last-child");
      assert.ok(await evaluate("document.querySelector('.lobby-room-heading').textContent.includes('24人')"));
      await layout();
      await capture(`public-24-${width}`);
      await evaluate("document.querySelector('#public-room-tab').focus()");
      await send("Input.dispatchKeyEvent", {type:"keyDown",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
      await send("Input.dispatchKeyEvent", {type:"keyUp",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
      await wait("document.querySelector('#invite-room-tab').getAttribute('aria-selected')==='true'");
      await layout();
      await capture(`invite-${width}`);
      await setInput("#invite-code", "ABCDEF123456ABCDEF123456");
      await setInput("#invite-room-name", "画面確認用の部屋");
      await click("#solo-room-tab");
      await layout();
      await capture(`solo-${width}`);
      await click("#invite-room-tab");
      assert.equal(await evaluate("document.querySelector('#invite-code').value"), "ABCDEF123456ABCDEF123456");
      assert.equal(await evaluate("document.querySelector('#invite-room-name').value"), "画面確認用の部屋");
      await click(".invite-create-button");
      await wait("document.querySelector('.invite-code-card')!==null");
      await layout();
      await capture(`invite-created-${width}`);
      await evaluate("window.__inviteFailure=true");
      await click(".invite-join-form button");
      await wait("document.querySelector('.invite-room-message')?.textContent.includes('有効期限')");
      await capture(`invite-error-${width}`);
      assert.equal(await evaluate("document.querySelector('#invite-code').value"), "ABCDEF123456ABCDEF123456");
      await evaluate("window.__inviteFailure=false;window.__inviteCalls=[]");
      await click(".invite-join-form button");
      await wait("document.querySelector('.immersive-room')!==null");
      assert.deepEqual(await evaluate("window.__inviteCalls.map(call=>call.requested_seat)"), ["席 A1", "席 A2"]);
      await capture(`invite-entered-${width}`);
      await click(".room-exit-button");
      await click("#public-room-tab");
      await click(".capacity-picker button:first-child");
      await click(".capacity-room-grid .start-button");
      await wait("document.querySelector('.room-seat-prompt')!==null");
      await click(".room-seat-prompt button");
      await click(".room-seat-picker-list button");
      await wait("document.querySelector('.room-session-fields')!==null");
      await capture(`public-entered-${width}`);
      await click(".room-exit-button");
      await click("#solo-room-tab");
      await click(".solo-room-choice .quiet-button");
      await wait("document.querySelector('.room-seat-prompt')!==null");
      await click(".room-seat-prompt button");
      await click(".room-seat-picker-list button");
      await wait("document.querySelector('.room-timer-actions .start-button')!==null");
      await click(".room-timer-actions .start-button");
      await wait("document.querySelector('.room-live-timer')!==null");
      await capture(`solo-started-${width}`);
      await evaluate("localStorage.removeItem('manabi-active-session-v1:00000000-0000-0000-0000-000000000001')");
      await evaluate("sessionStorage.setItem('lobby-presence-disabled','1')");
      await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
      await wait("document.querySelector('.home-reflection-card')!==null");
      await click(".mobile-tabs button[aria-label='勉強する']");
      await click("#invite-room-tab");
      await wait("document.querySelector('.lobby-invite-card button.quiet-button')!==null");
      await layout();
      await capture(`invite-unavailable-${width}`);
      await click(".lobby-invite-card button.quiet-button");
      await wait("document.querySelector('.settings-page')!==null");
      await evaluate("sessionStorage.removeItem('lobby-presence-disabled')");
      continue;
    }
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.mobile-tabs button')].map(b=>b.getAttribute('aria-label'))"),["ホーム","勉強する","ふりかえる","フレンド","ペット"]);
    assert.equal(await evaluate("document.querySelectorAll('.topbar-tools button').length"),3);
    await capture(`home-priorities-${width}`);
    await click(".topbar-tools .character-quick-button");
    await wait("document.querySelector('.character-maker') !== null");
    assert.equal(await evaluate("document.querySelector('.character-quick-button').getAttribute('aria-current')"),"page");
    await capture(`character-shortcut-${width}`);
    await click(".mobile-tabs button[aria-label='ペット']");
    await wait("document.querySelector('.pet-nutrition') !== null");
    await click(".mobile-tabs button[aria-label='フレンド']");
    await wait("document.querySelector('.social-preferences') !== null");
    assert.equal(await evaluate("document.querySelector('#friend-tab-list').getAttribute('aria-selected')"), "true");
    assert.equal(await evaluate("document.querySelector('#friend-panel-add').hidden"), true);
    assert.equal(await evaluate("document.querySelector('.friend-sharing').open"), false);
    await capture(`friends-list-${width}`);
    await click("#friend-list .friend-manage summary");
    assert.equal(await evaluate("document.querySelector('#friend-list .friend-manage').open"), true);
    await click("#friend-list .friend-manage summary");
    await evaluate("document.querySelector('#friend-tab-list').focus()");
    await send("Input.dispatchKeyEvent", {type:"keyDown",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
    await send("Input.dispatchKeyEvent", {type:"keyUp",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
    await wait("document.querySelector('#friend-tab-add').getAttribute('aria-selected')==='true'");
    await evaluate("(()=>{const e=document.querySelector('#friend-code');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'ABC123');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await click(".social-code button");
    await wait("document.querySelector('.social-code code') !== null");
    await capture(`friends-add-${width}`);
    await click("#friend-tab-ranking");
    await capture(`friends-ranking-opt-out-${width}`);
    await click(".friend-sharing > summary");
    assert.equal(await evaluate("document.querySelectorAll('.social-preferences input:checked').length"), 0);
    await click(".social-preferences label:nth-of-type(1) input");
    await wait("window.__fixturePreferences.presence===true");
    await click(".social-preferences label:nth-of-type(2) input");
    await wait("document.querySelectorAll('.social-standings li').length===2");
    await click(".social-metrics button:nth-child(2)");
    assert.ok(await evaluate("document.querySelector('.social-standings li').textContent.includes('ふたば')"));
    await capture(`friends-sharing-${width}`);
    await click(".friend-sharing > summary");
    await capture(`friends-ranking-${width}`);
    await click("#friend-tab-add");
    assert.equal(await evaluate("document.querySelector('#friend-code').value"), "ABC123");
    assert.ok(await evaluate("document.querySelector('.social-code code').textContent.length>0"));
    await click("#friend-tab-list");
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await click("#friend-list .start-button");
    await wait("window.__fixtureActions.some(action=>action.p_action==='invite')");
    await wait("!document.querySelector('.social-heading button').disabled");
    await evaluate("window.__friendDashboard.friends=[];window.__friendDashboard.invitations=[];window.__friendDashboard.requests=[]");
    await click(".social-heading button");
    await wait("document.querySelector('.friend-empty') !== null");
    await capture(`friends-empty-${width}`);
    await click(".friend-empty button");
    assert.equal(await evaluate("document.querySelector('#friend-tab-add').getAttribute('aria-selected')"), "true");
    await evaluate("window.__socialFailure=true");
    await click(".social-heading button");
    await wait("document.querySelector('.social-error')?.textContent.includes('DB更新')");
    await capture(`friends-missing-migration-${width}`);
    await click(".mobile-tabs button:nth-child(3)");
    await wait("document.querySelector('#record-talk-tab')?.getAttribute('aria-selected')==='true'");
    await capture(`talk-${width}`);
    await evaluate("(()=>{const e=document.querySelector('#reflection');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'画面確認用のおはなし。タブを変えても残ります。');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await evaluate("document.querySelector('#record-talk-tab').focus()");
    await send("Input.dispatchKeyEvent", {type:"keyDown",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
    await send("Input.dispatchKeyEvent", {type:"keyUp",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
    await wait("document.querySelector('#record-insights-tab')?.getAttribute('aria-selected')==='true'");
    assert.ok(await evaluate("document.querySelector('#reflection').value.includes('残ります')"));
    await wait("document.querySelectorAll('.subject-distribution li').length===6");
    assert.ok(await evaluate("document.querySelector('.reflection-assessment').textContent.includes('+5 XP')"));
    await capture(`distribution-time-xp-${width}`);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await click("#record-history-tab");
    await evaluate("document.querySelector('#record-history-tab').focus()");
    assert.ok(await evaluate("document.querySelector('#reflection').value.includes('残ります')"));
    await capture(`notebook-${width}`);
    // Failed editing must keep the input and must not announce success.
    await click(".history-entry .edit-log");
    await wait("document.querySelector('.history-edit-input') !== null");
    await evaluate("window.__editFailure=true");
    await click(".history-edit-actions button:first-child");
    await wait("document.querySelector('.toast-message')?.textContent.includes('保存できません')");
    assert.ok(await evaluate("document.querySelector('.history-edit-input').value.length>0"));
    await capture(`record-edit-error-${width}`);
    await evaluate("window.__editFailure=false");
    await click(".history-edit-actions button:first-child");
    await wait("document.querySelector('.history-edit-input') === null");
    // Account dialog: focus enters, wraps in both directions, Escape restores.
    await evaluate("document.querySelector('.topbar-tools .account-settings-trigger').focus()");
    await click(".topbar-tools .account-settings-trigger");
    await wait("document.querySelector('.profile-settings-dialog') !== null");
    assert.ok(await evaluate("document.querySelector('.profile-settings-dialog').contains(document.activeElement)"));
    await send("Input.dispatchKeyEvent", {type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9,modifiers:8});
    await send("Input.dispatchKeyEvent", {type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9,modifiers:8});
    assert.ok(await evaluate("document.querySelector('.profile-settings-dialog').contains(document.activeElement)"));
    await send("Input.dispatchKeyEvent", {type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    await send("Input.dispatchKeyEvent", {type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    assert.ok(await evaluate("document.activeElement.classList.contains('modal-close')"));
    await capture(`account-dialog-${width}`);
    await send("Input.dispatchKeyEvent", {type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    await send("Input.dispatchKeyEvent", {type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    await wait("document.querySelector('.profile-settings-dialog') === null");
    assert.ok(await evaluate("document.activeElement.classList.contains('account-settings-trigger')"));
    await click("#record-talk-tab");
    await click(".reflection-save-actions button");
    await wait("document.querySelector('#record-history-tab')?.getAttribute('aria-selected')==='true'");
    assert.ok(await evaluate("document.querySelector('.history-list').textContent.includes('タブを変えても残ります')"));
    await capture(`saved-notebook-${width}`);
    // Cloud user timer survives a reload; fixture writes never reach Supabase.
    await click(".mobile-tabs button:nth-child(2)");
    await click("#solo-room-tab");
    await click(".solo-room-choice button");
    await wait("document.querySelector('.room-seat-prompt button') !== null");
    await click(".room-seat-prompt button");
    await click(".room-seat-picker-list button:not(:disabled)");
    await click(".room-timer-actions .start-button");
    await wait("JSON.parse(localStorage.getItem('manabi-active-session-v1:00000000-0000-0000-0000-000000000001') || '{}').timerRunning===true");
    await evaluate("(()=>{const key='manabi-active-session-v1:00000000-0000-0000-0000-000000000001',s=JSON.parse(localStorage.getItem(key));s.timerSeconds=123;s.timerStartedAt=Date.now()-2000;localStorage.setItem(key,JSON.stringify(s));})()");
    await send("Page.navigate", {url:"http://localhost:3000/?designPreview=1"});
    await wait("document.querySelector('.home-today-card .start-button')?.textContent.includes('戻る')");
    await click(".home-today-card .start-button");
    await wait("document.querySelector('.room-live-timer') !== null");
    assert.ok(await evaluate("document.querySelector('.room-live-timer').textContent.includes('00:02:')"));
    await capture(`timer-restored-${width}`);
    await evaluate("localStorage.removeItem('manabi-active-session-v1:00000000-0000-0000-0000-000000000001')");
    await send("Page.navigate", {url:"http://localhost:3000/admin/reports?designPreview=1"});
    await wait("document.querySelector('.moderation-card') !== null");
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await capture(`admin-reports-${width}`);
    await evaluate("sessionStorage.setItem('review-block-goal','1')");
    await send("Page.navigate", {url:"http://localhost:3000/?designPreview=1"});
    await wait("document.querySelector('.home-reflection-card') !== null");
    assert.ok(await evaluate("!document.querySelector('.home-dashboard').textContent.includes('NaN')"));
    await capture(`storage-unavailable-${width}`);
    await evaluate("sessionStorage.removeItem('review-block-goal')");
  }
  console.log(lobbyOnly ? "UI passed: public capacity, keyboard tabs, invite draft preservation, creation/error/retry/seat fallback, public entry and solo timer at 360/390/768/1440px. Synthetic data only." : "UI passed: friend panels, keyboard navigation, code preservation, sharing settings, management, empty state, synthetic invitations/rankings; reflection, account and timer regressions at 360/390/1440px. No real account/network mutations.");
} finally {
  if (scriptId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
  await evaluate("localStorage.removeItem('manabi-active-session-v1:00000000-0000-0000-0000-000000000001')").catch(() => {});
  await evaluate("sessionStorage.removeItem('review-block-goal')").catch(() => {});
  await evaluate("sessionStorage.removeItem('lobby-presence-disabled')").catch(() => {});
  await send("Network.clearBrowserCookies");
  await send("Page.navigate", { url: "about:blank" });
  ws.close();
}
