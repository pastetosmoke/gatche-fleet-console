import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const raw=readFileSync(new URL('./worker.js',import.meta.url),'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}")
  .replace("import consoleHTML from './console-html.js';","const consoleHTML='base';")
  .replace("import wallAdminHTML from './wall-admin-html.js';","const wallAdminHTML='<p>wall admin</p>'")
  .replace("import wallQr from './wall-qr.js';","import wallQr from '"+new URL('./wall-qr.js',import.meta.url).href+"';")
  .replace("import fleetHTML from './fleet-readonly-html.js';","const fleetHTML='fleet';");
const {default: worker}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const origin='https://fixture.invalid';
const cfg={
  VIEW_SECRET:crypto.randomUUID()+crypto.randomUUID(), REG_CODE:crypto.randomUUID()+crypto.randomUUID(), PILOT_EXPIRES:new Date(Date.now()+3e6).toISOString(),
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
 assert.doesNotMatch(await (await req('/console/'+page)).text(),/fleet-screen-request-v1/);
}
const resp=await req('/console/devices');
assert.match(resp.headers.get('Content-Security-Policy'),/img-src blob:;/);
assert.match(await (await req('/console/devices?view=mobile')).text(),/M-01のETV画面/);
const html=await resp.text();
assert.doesNotMatch(html,/fleet-screen-start/);
const js=html.match(/<script>(\(function fleetScreenCapture[\s\S]+?)<\/script>/)[1];
const fields={};
const eventTarget=(options={})=>Object.assign({handlers:{},hidden:true,addEventListener(ev,fn){this.handlers[ev]=fn},removeAttribute(k){delete this[k]}},options);
for(const x of ['dialog','status','image','download','close'])fields['fleet-screen-'+x]=eventTarget();
const f=x=>fields['fleet-screen-'+x];
Object.assign(f('dialog'),{showModal(){this.open=true;},close(){this.open=false;this.handlers.close();}});
const context=eventTarget(),endpoint={};
const frame={contentWindow:endpoint};
const calls=[],revoked=[];
let next;
runInNewContext(js,{
 document:{getElementById:n=>n==='fleet-console-view'?frame:fields[n]},window:context,AbortSignal,Uint8Array,
 URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:u=>revoked.push(u)},
 async fetch(path,init){calls.push([path,init]);return next;}
});
assert.equal(calls.length,0,'no capture on page load');
const message=(source,origin,data)=>context.handlers.message({source,origin,data});
const trigger={type:'fleet-screen-request-v1',device:'M-01'};
const request=()=>message(endpoint,'null',trigger);
await message({},'null',trigger);
await message(endpoint,origin,trigger);
await message(endpoint,'null',{...trigger,device:'M-02'});
await message(endpoint,'null',{...trigger,type:'wrong'});
assert.equal(calls.length,0);
let resolve;
next=new Promise(r=>resolve=r);
const click=request();
assert.equal(f('dialog').open,true);
await request();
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
await request();
assert.equal(calls.length,1,'never capture repeatedly with an open dialog');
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
 await request();
 assert.equal(f('status').textContent,message);
 assert.equal(f('image').hidden,true);
 f('close').handlers.click();
}
for(const invalid of [
 new Response('content',{headers:{'Content-Type':'text/html'}}),
 new Response('<html>bad</html>',{headers:{'Content-Type':'image/png'}})
]){
 next=invalid;
 await request();
 assert.equal(f('status').textContent,'ETVからPNG画像が返りませんでした。');
 assert.equal(f('image').hidden,true);
 f('close').handlers.click();
}
let resolveHidden;
next=new Promise(r=>resolveHidden=r);
const whileClosing=request();
f('close').handlers.click();
resolveHidden(new Response(png,{headers:{'Content-Type':'image/png'}}));
await whileClosing;
assert.equal(f('image').hidden,true,'closed dialog does not surface a late response');
console.log('PASS: devices-only, authenticated same-origin screen request, no auto capture, PNG validation, errors, duplicate guard and cleanup.');
