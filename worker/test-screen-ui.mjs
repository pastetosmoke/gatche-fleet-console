import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const raw=readFileSync(new URL('./worker.js',import.meta.url),'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}")
  .replace("import consoleHTML from './console-html.js';","const consoleHTML='base';");
const {default: worker}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const origin='https://fixture.invalid';
const cfg={
  VIEW_SECRET:'v'.repeat(40), REG_CODE:'r'.repeat(40), PILOT_EXPIRES:new Date(Date.now()+3e6).toISOString(),
  ASSETS:{fetch(){throw Error('Shell should not fetch an asset');}},
  PILOT:{getByName(){throw Error('No cabinet is used in these tests');}}
};
const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:'password='+cfg.VIEW_SECRET}),cfg);
const auth=login.headers.get('Set-Cookie').split(';')[0];
const req=(p,headers={Cookie:auth})=>worker.fetch(new Request(origin+p,{headers}),cfg);
assert.equal((await req('/console/devices',{})).status,303);
assert.equal((await req('/api/v1/screen.png',{})).status,401);
assert.equal((await req('/api/v1/screen.png',{Cookie:auth,'Sec-Fetch-Site':'cross-site'})).status,403);
for(const page of ['home','inventory','sales','reconciliation','media','upload']){
 assert.doesNotMatch(await (await req('/console/'+page)).text(),/fleet-screen-start/);
}
const resp=await req('/console/devices');
assert.match(resp.headers.get('Content-Security-Policy'),/img-src blob:;/);
assert.match(await (await req('/console/devices?view=mobile')).text(),/ETVのスクショを撮る/);
const html=await resp.text();
const js=html.match(/<script>(\(function fleetScreenCapture[\s\S]+?)<\/script>/)[1];
const fields={};
const eventTarget=(options={})=>Object.assign({handlers:{},hidden:true,addEventListener(ev,fn){this.handlers[ev]=fn},removeAttribute(k){delete this[k]}},options);
for(const x of ['start','dialog','status','image','download','close'])fields['fleet-screen-'+x]=eventTarget();
const f=x=>fields['fleet-screen-'+x];
Object.assign(f('dialog'),{showModal(){this.open=true;},close(){this.open=false;this.handlers.close();}});
const context=eventTarget();
const calls=[],revoked=[];
let next;
runInNewContext(js,{
 document:{getElementById:n=>fields[n]},window:context,AbortSignal,Uint8Array,
 URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:u=>revoked.push(u)},
 async fetch(path,init){calls.push([path,init]);return next;}
});
assert.equal(calls.length,0,'no capture on page load');
let resolve;
next=new Promise(r=>resolve=r);
const click=f('start').handlers.click();
assert.equal(f('start').disabled,true);
assert.equal(f('dialog').open,true);
await f('start').handlers.click();
assert.equal(calls.length,1,'one request while inflight');
assert.equal(calls[0][0],'/api/v1/screen.png');
assert.equal(calls[0][1].credentials,'same-origin');
assert.equal(calls[0][1].cache,'no-store');
assert.equal(calls[0][1].redirect,'error');
const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0]);
resolve(new Response(png,{headers:{'Content-Type':'image/png'}}));
await click;
assert.equal(f('image').src,'blob:fixture');
assert.equal(f('download').href,'blob:fixture');
f('close').handlers.click();
assert.equal(f('image').hidden,true);
assert.equal(f('download').hidden,true);
assert.deepEqual(revoked,['blob:fixture']);
for(const [status,error,message] of [
 [409,'cabinet_offline','筐体に接続できません。'],
 [429,'previous_command_pending','別の操作が処理中です。'],
 [410,'test_window_closed','試験公開の期限が切れています。'],
 [504,'screen_result_unavailable','ETVから画像を受け取れませんでした。']
]){
 next=Response.json({error},{status});
 await f('start').handlers.click();
 assert.equal(f('status').textContent,message);
 assert.equal(f('image').hidden,true);
 f('close').handlers.click();
}
for(const invalid of [
 new Response('content',{headers:{'Content-Type':'text/html'}}),
 new Response('<html>bad</html>',{headers:{'Content-Type':'image/png'}})
]){
 next=invalid;
 await f('start').handlers.click();
 assert.equal(f('status').textContent,'ETVからPNG画像が返りませんでした。');
 assert.equal(f('image').hidden,true);
 f('close').handlers.click();
}
let resolveHidden;
next=new Promise(r=>resolveHidden=r);
const whileClosing=f('start').handlers.click();
f('close').handlers.click();
resolveHidden(new Response(png,{headers:{'Content-Type':'image/png'}}));
await whileClosing;
assert.equal(f('image').hidden,true,'closed dialog does not surface a late response');
console.log('PASS: devices-only, authenticated same-origin screen request, no auto capture, PNG validation, errors, duplicate guard and cleanup.');
