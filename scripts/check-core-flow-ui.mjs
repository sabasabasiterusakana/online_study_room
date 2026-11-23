import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const targets = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const socket = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
let id = 0;
const pending = new Map();
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data), request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result);
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
const evaluate = async expression => {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};
async function wait(expression) {
  for (let n = 0; n < 100; n++) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${expression}`);
}
const output = "docs/design/screenshots/2026-11-19/forest";
async function capture(name) {
  await new Promise(resolve => setTimeout(resolve, 600));
  const height = await evaluate("document.documentElement.scrollHeight");
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: await evaluate("innerWidth"), height, scale: 1 } });
  await writeFile(`${output}/${name}.png`, Buffer.from(data, "base64"));
}
try {
  await mkdir(output, { recursive: true });
  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  for (const width of [390, 1440]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width === 390 });
    await send("Page.navigate", { url: pathToFileURL(resolve("docs/design/concepts/2026-11-19-core-flow.html")).href });
    await wait("document.querySelectorAll('.phone').length===3");
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await capture(`concepts-${width}`);
    await evaluate("document.querySelectorAll('[data-talk]').forEach(b=>b.click())");
    assert.equal(await evaluate("[...document.querySelectorAll('.conversation')].filter(e=>getComputedStyle(e).display!=='none').length"), 3);
    await capture(`concept-conversations-${width}`);
    await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
    await wait("document.querySelector('.topbar-tools > span')?.textContent.length>0");
    assert.equal(await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()"), "#f7faf6");
    assert.ok(await evaluate("document.querySelector('.home-today-card .start-button').getBoundingClientRect().height>=48"));
    assert.ok(await evaluate("Boolean(document.querySelector('.home-focus-card .home-growth-card'))"));
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await capture(`home-${width}`);
    await evaluate("document.querySelector('.home-today-card .start-button').click()");
    await wait("document.querySelector('.room-lobby')");
    await evaluate("[...document.querySelectorAll('.mobile-tabs button')].find(b=>b.textContent.includes('ホーム')).click()");
    await wait("document.querySelector('.home-growth-card')");
    await evaluate("document.querySelector('.home-growth-card .quiet-button').click()");
    await wait("document.querySelector('.pet-nutrition')");
    assert.equal(await evaluate("document.querySelectorAll('.pet-nutrition li').length"), 6);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await capture(`nutrition-${width}`);
    for (const label of ["勉強する", "ふりかえる", "キャラ"]) {
      await evaluate(label === "キャラ" ? "document.querySelector('.character-quick-button').click()" : `[...document.querySelectorAll('.mobile-tabs button')].find(b=>b.textContent.includes(${JSON.stringify(label)})).click()`);
      await wait(`document.querySelector('.breadcrumbs b')?.textContent === ${JSON.stringify(label === "勉強する" ? "部屋を選ぶ" : label === "キャラ" ? "キャラ" : label)}`);
      assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
      await capture(`${label === "勉強する" ? "lobby" : label === "キャラ" ? "avatar" : "reflection"}-${width}`);
    }
    await evaluate("document.querySelector('[aria-label=\"設定を開く\"]').click()");
    await wait("document.querySelector('.settings-page')");
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}`));
    await capture(`settings-${width}`);
  }
  console.log("UI passed: forest home, primary action, pet link, lobby/reflection/avatar, 3 concepts and conversations, 6 nutrients, no overflow at 390/1440px, reduced motion.");
} finally { socket.close(); }
