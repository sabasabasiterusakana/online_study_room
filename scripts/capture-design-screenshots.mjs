import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";

const desktop = process.argv.includes("--desktop");
const requestedWidth = Number(process.argv.find(arg => arg.startsWith("--width="))?.split("=")[1]);
const viewportWidth = requestedWidth || (desktop ? 1440 : 390);
const output = `docs/design/screenshots/2026-11-19/review/${viewportWidth}`;
const review = [];
const runtimeErrors = [];
const clippedNavigation = [];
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
  if (message.method === "Runtime.exceptionThrown") runtimeErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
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
  review.push({ name, ...await evaluate(`(() => {
    const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
    const controls=[...document.querySelectorAll('button,input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(visible);
    return {overflow:document.documentElement.scrollWidth>innerWidth,smallControls:controls.filter(e=>e.getBoundingClientRect().height<40).map(e=>({text:e.getAttribute('aria-label')||e.textContent.trim().slice(0,45),height:Math.round(e.getBoundingClientRect().height),font:getComputedStyle(e).fontSize})),smallText:[...document.querySelectorAll('p,label,legend,small')].filter(visible).filter(e=>parseFloat(getComputedStyle(e).fontSize)<12).slice(0,15).map(e=>({text:e.textContent.trim().slice(0,55),font:getComputedStyle(e).fontSize}))};
  })()`) });
  const clipped = await evaluate(`([...document.querySelectorAll('.room-bottom-tabs button,.primary-nav button,.topbar-tools button,.character-category-nav button,[role=tab]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&(r.left < -1 || r.right > innerWidth+1)}).map(e=>e.getAttribute('aria-label')||e.textContent.trim()))`);
  if (clipped.length) clippedNavigation.push({ name, controls: clipped });
  console.log(`${name}: ${width}x${height}`);
}

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: viewportWidth, height: desktop ? 960 : 844, deviceScaleFactor: 1, mobile: !desktop,
  screenWidth: viewportWidth, screenHeight: desktop ? 960 : 844,
});
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
await delay(3500);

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
await clickButton(nav("ペット"));
await capture("11-pet");
await clickButton(`button.classList.contains('character-quick-button')`);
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

await writeFile(join(output,"review.json"),JSON.stringify({review,runtimeErrors,clippedNavigation},null,2));
console.log(JSON.stringify({screens:review.length,overflows:review.filter(item=>item.overflow).map(item=>item.name),runtimeErrors}));
socket.close();
assert.equal(review.length,17);
assert.equal(review.some(item=>item.overflow),false,"A reviewed screen overflows horizontally");
assert.equal(runtimeErrors.length,0,"Browser runtime exception in review");
assert.equal(clippedNavigation.length,0,`Navigation clipped: ${JSON.stringify(clippedNavigation)}`);
