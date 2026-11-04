import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const socket = new WebSocket(targets.find(item => item.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let id=0; const pending=new Map(), errors=[];
socket.addEventListener('message',({data})=>{const m=JSON.parse(data),p=pending.get(m.id);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);if(p){pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}});
const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expression){for(let i=0;i<120;i++){if(await evaluate(`Boolean(${expression})`))return;await delay(200);}throw new Error('Missing: '+expression);}
async function click(label){await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`);await delay(250);}
const accessoryReview=process.argv.includes('--accessories');
const output=accessoryReview ? 'docs/design/screenshots/2026-10-29-accessories' : 'docs/design/screenshots/2026-10-29-pets';

async function capture(name){await delay(350);const height=await evaluate('document.documentElement.scrollHeight'),width=await evaluate('window.innerWidth');const s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1}});await writeFile(`${output}/${name}.png`,Buffer.from(s.data,'base64'));}
try{
 await mkdir(output,{recursive:true});await send('Runtime.enable');await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Page.navigate',{url:'http://localhost:3000/pet-model-preview?designPreview=1'});
 await wait("document.querySelector('canvas') && document.querySelectorAll('.pet-portrait').length===3");await delay(1800);
 for(const level of [1,5,10]){await click('レベル'+level);assert.equal(await evaluate('document.documentElement.scrollWidth<=390'),true);await capture('model-level-'+level);}
 for(const angle of ['斜め','横','後ろ']){await click(angle);await capture('model-'+({'斜め':'angle','横':'side','後ろ':'back'}[angle]));}
 await click('正面');
 for(const item of ['pet-flower-crown','pet-coral-scarf','pet-golden-sprout']){
  await evaluate(`(()=>{const select=document.querySelector('select');select.value='${item}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  if(accessoryReview){for(const level of [1,5,10]){await click('レベル'+level);assert.equal(await evaluate("document.querySelectorAll('.pet-portrait[aria-label*=\"装着\"]').length"),3);await capture(`model-${item}-level-${level}`);}}
  else await capture('model-'+item);
 }
 assert.equal(errors.length,0,JSON.stringify(errors));
 await send('Page.navigate',{url:'http://localhost:3000/?designPreview=1'});
 await wait("document.querySelector('.home-growth-card .pet-portrait')");await capture('home-pet');

 await evaluate("Array.from(document.querySelectorAll('.mobile-tabs button')).find(b=>b.textContent.includes('まめ')).click()");
 await wait("document.querySelector('.pet-card .pet-portrait')");
 for(const label of ['まめ','くも','ぽか']){
  await evaluate(`Array.from(document.querySelectorAll('.pet-species-picker button')).find(b=>b.querySelector('b').textContent===${JSON.stringify(label)}).click()`);await delay(200);await capture('pet-page-'+({'まめ':'sprout','くも':'cloud','ぽか':'ember'}[label]));
 }
 await evaluate("Array.from(document.querySelectorAll('.mobile-tabs button')).find(b=>b.textContent.includes('勉強する')).click()");
 await wait("document.querySelector('#solo-room-tab')");await evaluate("document.querySelector('#solo-room-tab').click()");
 await evaluate("document.querySelector('#solo-room-panel button').click()");
 await wait("document.querySelector('.room-seat-prompt button')");await evaluate("document.querySelector('.room-seat-prompt button').click()");
 await evaluate("document.querySelector('.room-seat-picker-list button:not(:disabled)').click()");
 await delay(1800);await evaluate("document.querySelector('button[aria-label=\"パネルを閉じる\"]').click()");await capture('room-pet');
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await evaluate("window.dispatchEvent(new Event('room-camera-reset'))");await delay(800);await capture('room-pet-desktop');
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log('Passed: 3D growth, angles, all accessories; portraits in home/pet views; solo room seating; 390px and reduced motion.');
}finally{socket.close();}
