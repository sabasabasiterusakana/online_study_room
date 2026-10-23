import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const desktop = process.argv.includes("--desktop");
const output = `docs/design/screenshots/2026-10-20/${desktop ? "desktop" : "mobile"}`;
await mkdir(output, { recursive: true });

const targets = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const target = targets.find((item) => item.type === "page");
if (!target) throw new Error("Edge remote debugging page was not found.");

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (!message.id) return;
  const waiter = pending.get(message.id);
  if (!waiter) return;
  pending.delete(message.id);
  message.error ? waiter.reject(new Error(message.error.message)) : waiter.resolve(message.result);
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

const delay = (ms = 700) => new Promise((resolve) => setTimeout(resolve, ms));
async function clickButton(predicate) {
  const found = await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(button => ${predicate});
    if (!button) return false;
    button.click(); return true;
  })()`);
  if (!found) throw new Error(`Button not found: ${predicate}`);
  await delay();
}

async function capture(name) {
  await delay(900);
  const dimensions = await evaluate(`({ width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight })`);
  const width = Math.max(360, dimensions.width);
  const height = Math.max(700, Math.min(12000, dimensions.height));
  const image = await send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height, scale: 1 },
  });
  await writeFile(join(output, `${name}.png`), Buffer.from(image.data, "base64"));
  console.log(`${name}: ${width}x${height}`);
}

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: desktop ? 1440 : 390, height: desktop ? 960 : 844, deviceScaleFactor: 1, mobile: !desktop,
  screenWidth: desktop ? 1440 : 390, screenHeight: desktop ? 960 : 844,
});
await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
await delay(3500);

console.log("title:", await evaluate("document.title"));
console.log("buttons:", await evaluate(`[...document.querySelectorAll('button')].map(button => button.innerText.trim().replace(/\\s+/g,' ')).filter(Boolean)`));
await capture("01-home");

const nav = (label) => `button.classList.contains('nav-item') && button.querySelector('b')?.textContent.trim() === ${JSON.stringify(label)}`;
await clickButton(nav("勉強する"));
await capture("02-room-picker-public");
await clickButton(`button.id === 'invite-room-tab'`);
await capture("03-room-picker-friends");
await clickButton(`button.id === 'solo-room-tab'`);
await capture("04-room-picker-solo");
await clickButton(`button.innerText.includes('ひとりの集中室へ')`);
await capture("05-study-room");
console.log("room buttons:", await evaluate(`[...document.querySelectorAll('button')].map(button=>button.innerText.trim().replace(/\\s+/g,' ')).filter(Boolean)`));

await clickButton(`button.innerText.includes('席を一覧から選ぶ')`);
await capture("06-study-room-seat-picker");
await clickButton(`button.getAttribute('aria-label')?.endsWith('を選ぶ')`);
await capture("07-study-room-timer-setup");
await clickButton(`button.innerText.includes('勉強をはじめる')`);
await capture("08-study-room-running");
await clickButton(`button.classList.contains('room-live-timer')`);
await capture("09-study-room-running-controls");
await clickButton(nav("ふりかえる"));
await capture("10-reflection-records");
await clickButton(nav("まめ"));
await capture("11-pet");
await clickButton(nav("キャラ"));
await capture("12-character-maker");
await clickButton(`button.getAttribute('aria-label') === '設定を開く'`);
await capture("13-settings");
await send("Page.navigate", { url: "http://localhost:3000/login?next=%2Faccount-settings" });
await delay(1800);
await capture("14-account-settings-login-required");

await send("Page.navigate", { url: "http://localhost:3000/privacy?designPreview=1" });
await delay(2000);
await capture("15-privacy");
await send("Page.navigate", { url: "http://localhost:3000/login" });
await delay(2000);
await capture("16-login");

await send("Page.navigate", { url: "http://localhost:3000/admin/reports?designPreview=1" });
await delay(2200);
await capture("17-admin-reports-unauthed");

socket.close();
