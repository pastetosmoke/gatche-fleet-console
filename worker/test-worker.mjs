import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { generateKeyPairSync,sign,createHash } from 'node:crypto';
const raw=readFileSync(new URL('./worker.js',import.meta.url),'utf8')
 .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {constructor(c,e){this.ctx=c;this.env=e}}")
 .replace("import consoleHTML from './console-html.js';","const consoleHTML='<p>test console</p>'");
const {default: w,PilotCabinet}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const m=new Map(), st={get:async k=>structuredClone(m.get(k)),put:async(k,v)=>m.set(k,structuredClone(v))};
st.transaction=async f=>f(st);
const cfg={VIEW_SECRET:'v'.repeat(40),REG_CODE:'r'.repeat(40),PILOT_EXPIRES:new Date(Date.now()+3600e3).toISOString()};
const d=new PilotCabinet({storage:st},cfg);
cfg.PILOT={getByName:()=>d};
const origin='https://test.example';
const req=(path,init={})=>w.fetch(new Request(origin+path,init),cfg);
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const pub=publicKey.export({format:'der',type:'spki'}).toString('base64');
let i=0;
function device(path,payload,key=privateKey,nonce=null){
 const s=JSON.stringify(payload),t=String(Date.now()),n=nonce||String(++i).padStart(32,'0');
 const hash=createHash('sha256').update(s).digest('hex');
 const proof=sign('sha256',Buffer.from(['fleet-pilot-v1','test.example',path,t,n,hash].join('\n')),key).toString('base64');
 return req(path,{method:'POST',headers:{'Content-Type':'application/json','X-Fleet-Time':t,'X-Fleet-Nonce':n,'X-Fleet-Signature':proof,'X-Fleet-Registration':cfg.REG_CODE},body:s});
}
const login=await req('/login',{method:'POST',headers:{Origin:origin},body:'password='+cfg.VIEW_SECRET});
assert.equal(login.status,303);
const auth=login.headers.get('Set-Cookie').split(';')[0];
const claim='/device/v1/claim',msg='/device/v1/messages';
assert.equal((await req('/api/v1/status')).status,401);
assert.equal((await req('/api/v1/screen.png')).status,401);
assert.equal((await device(claim,{pub})).status,200);
assert.equal((await device(claim,{pub:generateKeyPairSync('ec',{namedCurve:'P-256'}).publicKey.export({format:'der',type:'spki'}).toString('base64')})).status,401);
const state={connected:true,age:70,status:{ram:'0001',valid:15,keys:'HHHH',stock:49,ip:'private'}};
const post=(p,b,ori=origin)=>req(p,{method:'POST',headers:{Cookie:auth,Origin:ori,'Content-Type':'application/json'},body:JSON.stringify(b)});
assert.equal((await post('/api/v1/key',{key:'2'})).status,409);
const n='f'.repeat(32);
assert.equal((await device(msg,{state},privateKey,n)).status,200);
assert.equal((await device(msg,{state},privateKey,n)).status,409);
const st1=await(await req('/api/v1/status',{headers:{Cookie:auth}})).json();
assert.equal(st1.status.ram,'0001');assert.equal(st1.status.ip,undefined);
assert.equal((await post('/api/v1/press',{key:'back',ms:300},'https://else.example')).status,403);
assert.equal((await post('/api/v1/command',{cmd:'ADD 50'})).status,404);
assert.equal((await post('/api/v1/key',{key:'9'})).status,400);
const queued=await post('/api/v1/press',{key:'back',ms:300});assert.equal(queued.status,202);
const job=(await(await device(msg,{state})).json()).command;
assert.equal(job.kind,'press');assert.equal(job.key,'back');
assert.equal((await(await device(msg,{state})).json()).command,null);
await device(msg,{state,result:{id:job.id,result:'usb_sent'}});
const ev=(await(await req('/api/v1/events',{headers:{Cookie:auth}})).json()).events;
assert.match(ev[0].r,/未確認/);
let snapPromise=req('/api/v1/screen.png',{headers:{Cookie:auth,'Sec-Fetch-Site':'same-origin'}});
await new Promise(r=>setTimeout(r,5));
const capture=(await(await device(msg,{state})).json()).command;
assert.equal(capture.kind,'screen');
const fixture=Buffer.alloc(45);fixture.set([137,80,78,71,13,10,26,10]);fixture.writeUInt32BE(1024,16);fixture.writeUInt32BE(1280,20);fixture.write('IEND',37,'ascii');
await device(msg,{state,result:{id:capture.id,result:'screen_captured',png:fixture.toString('base64')}});
const shot=await snapPromise;
assert.equal(shot.status,200);assert.equal(shot.headers.get('Content-Type'),'image/png');
console.log('PASS: signed enrollment, state, auth, origin, duplicate rejection, scoped one-shot commands, screenshot response');

