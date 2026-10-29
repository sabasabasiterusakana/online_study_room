// Local UI verification only. AI requests are intercepted with explicit fixtures;
// this script never sends learning text to OpenAI or changes a real account.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const targets = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const target = targets.find((item) => item.type === "page");
if (!target) throw new Error("Start the hidden Edge debug browser on port 9222 first.");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
let id = 0;
const pending = new Map();
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data), waiter = pending.get(message.id);
  if (!waiter) return;
  pending.delete(message.id);
  message.error ? waiter.reject(new Error(message.error.message)) : waiter.resolve(message.result);
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function wait(expression) {
  for (let attempt = 0; attempt < 100; attempt++) { if (await evaluate(`Boolean(${expression})`)) return; await delay(150); }
  throw new Error(`UI condition did not become true: ${expression}`);
}
async function setInput(selector, value) {
  await evaluate(`(() => { const field=document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field, ${JSON.stringify(value)}); field.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await delay(100);
}
async function click(text) { await evaluate(`(() => { const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}); if(!button) throw new Error('Button missing'); button.click(); })()`); await delay(150); }
const output = "docs/design/screenshots/2026-10-26-quality";
async function capture(name) {
  const height = await evaluate("document.documentElement.scrollHeight");
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 390, height, scale: 1 } });
  await writeFile(`${output}/${name}.png`, Buffer.from(shot.data, "base64"));
}
try {
  await mkdir(output, { recursive: true });
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.navigate", { url: "http://localhost:3000/?designPreview=1" });
  await wait("document.querySelector('.topbar-tools > span')?.textContent.length > 0");
  const { cookies } = await send("Network.getCookies", { urls: ["http://localhost:3000/"] });
  assert.equal(cookies.some((cookie) => /^sb-.*-auth-token/.test(cookie.name)), false, "Use an unsigned-in verification browser.");
  await evaluate("[...document.querySelectorAll('.mobile-tabs button')].find(b=>b.textContent.includes('ふりかえる')).click()");
  await wait("document.querySelector('#reflection')");
  assert.equal(await evaluate("document.querySelector('.reflect-button').disabled"), true);
  await evaluate(`(() => {
    const original=window.fetch.bind(window); window.__aiCalls=0; window.__aiHold=false; window.__aiError=false;
    window.fetch=async (url,options) => {
      if(url!=='/api/reflection') return original(url,options);
      window.__aiCalls++; const payload=JSON.parse(options.body);
      if(window.__aiHold) await new Promise(resolve=>{window.__aiRelease=resolve;});
      if(window.__aiError) return Response.json({error:'provider_limit'},{status:429});
      const assessment={accuracy:'supported',specificity:payload.stage==='question'?'partial':'concrete',accuracyReason:'（画面確認用）比例の関係が正しく説明されています。',specificityReason:payload.stage==='question'?'具体的な数の例を加えられそうです。':'数値で対応を説明しています。'};
      return Response.json(payload.stage==='question'
        ? {reaction:'（画面確認用）関係を説明してくれたね。',question:'例えば、どんな数の組があるかな？',feedback:'',source:'openai',assessment}
        : {reaction:'',question:'',feedback:'（画面確認用）具体的な数の例で、比例の関係が伝わるね。',source:'openai',assessment});
    };
  })()`);
  await setInput("#reflection", "比例では、一方が2倍になると、もう一方も2倍になります。");
  // Keyboard focus and submission, with reduced motion enabled.
  await evaluate("document.querySelector('.ai-disclosure a').focus()");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate("document.activeElement.id"), "reflection");
  await click("まめに教える →");
  await wait("document.querySelector('#reflection-answer')");
  assert.ok(await evaluate("document.querySelector('.reflection-assessment').textContent.includes('正確性') && document.querySelector('.reflection-assessment').textContent.includes('30 XP')"));
  await capture("reflection-question-mobile");
  await setInput("#reflection-answer", "例えば、xが1、2なら、yが3、6になります。");
  assert.ok(await evaluate("document.querySelector('.reflection-assessment').textContent.includes('基本の10 XP')"));
  await click("回答を送る →");
  await wait("document.querySelector('.reflection-save-actions button').textContent.includes('ふりかえりを保存')");
  assert.equal(await evaluate("window.__aiCalls"), 2);
  assert.ok(await evaluate("document.querySelector('.reflection-assessment').textContent.includes('35 XP')"));
  await capture("reflection-feedback-mobile");
  assert.equal(await evaluate("document.documentElement.scrollWidth<=390"), true);
  await click("ふりかえりを保存する →");
  // This isolated browser is not signed in. Saving must fail without clearing.
  await wait("document.querySelector('.reflection-error')?.textContent.includes('保存できません')");
  assert.ok(await evaluate("document.querySelector('#reflection').value.length>0 && document.querySelector('#reflection-answer').value.length>0"));
  await capture("reflection-save-error-mobile");
  await setInput("#reflection", "別の説明に書き直します。");
  assert.equal(await evaluate("Boolean(document.querySelector('#reflection-answer'))"), false);
  await evaluate("window.__aiHold=true");
  await click("まめに教える →");
  await click("まめが考えています…"); // Disabled: must not double-send.
  assert.equal(await evaluate("window.__aiCalls"), 3);
  await setInput("#reflection", "送信中に書き直した新しい説明です。");
  await evaluate("window.__aiRelease(); window.__aiHold=false");
  await delay(250);
  assert.equal(await evaluate("Boolean(document.querySelector('#reflection-answer'))"), false);
  await evaluate("window.__aiError=true");
  await click("まめに教える →");
  await wait("document.querySelector('.reflection-error')?.textContent.includes('AI側の利用枠')");
  assert.ok(await evaluate("document.querySelector('#reflection').value.includes('新しい説明')"));
  await capture("reflection-ai-error-mobile");
  console.log("UI passed: 390x844, reduced motion, keyboard focus, two stages, double-submit, stale reply, input preservation on AI/save errors.");
  const unauthenticated = await fetch("http://localhost:3000/api/reflection", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: "{}" });
  assert.equal(unauthenticated.status, 401);
  console.log("Live local API: unauthenticated request denied (401); no paid calls.");
} finally { socket.close(); }
