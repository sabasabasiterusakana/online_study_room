import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const target = targets.find(item => item.type === 'page');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let id = 0;
const pending = new Map();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data), waiter = pending.get(message.id);
  if (waiter) { pending.delete(message.id); message.error ? waiter.reject(message.error) : waiter.resolve(message.result); }
});
const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const output = 'docs/design/screenshots/2026-10-29-pets';
try {
  await mkdir(output, { recursive: true });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/pet-visual-concepts.html?designPreview=1' });
  for(let attempt = 0; attempt < 100; attempt++) {
    if(await evaluate("document.querySelectorAll('[data-art] svg').length === 3")) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert.equal(await evaluate("document.querySelectorAll('[data-art] svg').length"), 3);
  for(const stage of [0, 1, 2]) {
    await evaluate(`document.querySelector('input[value="${stage}"]').click()`);
    assert.ok(await evaluate(`document.querySelector('[data-art] svg').getAttribute('aria-label').includes('${['はじめの姿','レベル5','レベル10'][stage]}')`));
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    await writeFile(`${output}/desktop-stage-${stage}.png`, Buffer.from(shot.data, 'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('input[value=\"0\"]').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth <= 390'), true);
  const height = await evaluate('document.documentElement.scrollHeight');
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 390, height, scale: 1 } });
  await writeFile(`${output}/mobile.png`, Buffer.from(shot.data, 'base64'));
  console.log('Passed: three concepts, three growth stages, 390px without horizontal overflow; screenshots saved.');
} finally { socket.close(); }
