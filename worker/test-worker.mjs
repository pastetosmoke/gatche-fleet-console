import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { generateKeyPairSync,sign,createHash } from 'node:crypto';
const raw=readFileSync(new URL('./worker.js',import.meta.url),'utf8')
 .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {constructor(c,e){this.ctx=c;this.env=e}}")
 .replace("import consoleHTML from './console-html.js';","const consoleHTML='<p>test console</p>'")
 .replace("import wallAdminHTML from './wall-admin-html.js';","const wallAdminHTML='<p>wall admin</p>'")
  .replace("import wallQr from './wall-qr.js';","import wallQr from '"+new URL('./wall-qr.js',import.meta.url).href+"';")
  .replace("import fleetHTML from './fleet-readonly-html.js';","const fleetHTML='<p>test fleet</p>'");
const {default: w,PilotCabinet}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const m=new Map(), st={get:async k=>structuredClone(m.get(k)),put:async(k,v)=>m.set(k,structuredClone(v))};
st.transaction=async f=>f(st);
const cfg={VIEW_SECRET:crypto.randomUUID()+crypto.randomUUID(),REG_CODE:crypto.randomUUID()+crypto.randomUUID(),PILOT_EXPIRES:new Date(Date.now()+3600e3).toISOString()};
const d=new PilotCabinet({storage:st},cfg);
const profileMap=new Map(),profileStorage={
 get:async k=>structuredClone(profileMap.get(k)),put:async(k,v)=>profileMap.set(k,structuredClone(v))
};
profileStorage.transaction=async f=>f(profileStorage);
const profileObject=new PilotCabinet({storage:profileStorage},cfg);
const wallData=new Map(), wallMockStorage={get:async k=>structuredClone(wallData.get(k)),put:async(k,v)=>wallData.set(k,structuredClone(v))};
wallMockStorage.transaction=async f=>f(wallMockStorage);
const wallTestObject=new PilotCabinet({storage:wallMockStorage},cfg);
const cabinets=new Map(), requestedCabinets=[];
cfg.PILOT={getByName:(name)=>{
 requestedCabinets.push(name);
 if(name==='test-cabinet-1')return d;
 if(name==='fleet-display-profile-m01-lane1')return profileObject;
 if(name==='fleet-wall-controller-v1')return wallTestObject;
 if(/^fleet-v2:M-\d{2,4}$/.test(name)){
  if(!cabinets.has(name)){
   const store=new Map(), storage={get:async k=>structuredClone(store.get(k)),put:async(k,v)=>store.set(k,structuredClone(v))};
   storage.transaction=async f=>f(storage);
   cabinets.set(name,new PilotCabinet({storage},cfg));
  }
  return cabinets.get(name);
 }
 throw Error('Unexpected object name: '+name);
}};
const origin='https://test.example';
const req=(path,init={})=>w.fetch(new Request(origin+path,init),cfg);
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const pub=publicKey.export({format:'der',type:'spki'}).toString('base64');
let i=0;
function device(path,payload,key=privateKey,nonce=null,reg=cfg.REG_CODE,extra={}){
 const s=JSON.stringify(payload),t=String(Date.now()),n=nonce||String(++i).padStart(32,'0');
 const hash=createHash('sha256').update(s).digest('hex');
 const proof=sign('sha256',Buffer.from(['fleet-pilot-v1','test.example',path,t,n,hash].join('\n')),key).toString('base64');
 return req(path,{method:'POST',headers:{'Content-Type':'application/json','X-Fleet-Time':t,'X-Fleet-Nonce':n,'X-Fleet-Signature':proof,'X-Fleet-Registration':reg,...extra},body:s});
}
const login=await req('/login',{method:'POST',headers:{Origin:origin},body:'password='+cfg.VIEW_SECRET});
assert.equal(login.status,303);
assert.equal(login.headers.get('Location'),'/console/home');
const auth=login.headers.get('Set-Cookie').split(';')[0];
const claim='/device/v1/claim',msg='/device/v1/messages';

const authH={headers:{Cookie:auth}};
const pages=['home','inventory','sales','reconciliation','devices','media','upload'];
let assetReads=0;
cfg.ASSETS={fetch:async req=>{
 assert.match(new URL(req.url).pathname,/^\/__fleet_pages\/(home|inventory|sales|reconciliation|devices|media|upload)(\.mobile)?\.html$/);
 assert.equal(req.headers.has('Cookie'),false);
 assetReads++;
 return new Response('<title>Fleet fixture only</title>');
}};
assert.equal((await req('/console')).status,303);
assert.equal((await req('/console-view/home')).status,303);
assert.equal((await req('/__fleet_pages/home.html')).status,404);
assert.equal((await req('/__fleet_pages/home.html',authH)).status,404);
assert.equal(assetReads,0);
assert.equal((await req('/console',authH)).headers.get('Location'),'/console/home');
assert.equal((await req('/console?view=mobile',authH)).headers.get('Location'),'/console/home?view=mobile');
for(const name of pages){
 const response=await req('/console/'+name,authH);
 assert.equal(response.status,200);
 const text=await response.text();
 assert.equal((text.match(/<iframe\b/g)||[]).length,1);
 assert.ok(text.includes('src="/console-view/'+name+'"'));
 assert.ok(text.includes('href="/console/'+name+'" aria-current="page"'));
 for(const link of pages)assert.ok(text.includes('href="/console/'+link+'"'));
}
const mobileShell=await req('/console/devices?view=mobile',authH);
assert.match(await mobileShell.text(),/src="\/console-view\/devices\?view=mobile"/);
for(const path of ['/console/typo','/console-view/typo','/console/upload?view=mobile','/console-view/upload?view=mobile','/console-view/home?view=mobile&more=1','/console-view/toString','/__fleet_pages/devices.mobile.html']){
 assert.equal((await req(path,authH)).status,404,path);
}
const shell=await req('/console/home',authH);
assert.equal(shell.status,200);
assert.match(shell.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
assert.doesNotMatch(shell.headers.get('Content-Security-Policy'),/unsafe-eval/);
assert.match(shell.headers.get('Cache-Control'),/no-store/);
const shellText=await shell.text();
assert.match(shellText,/sandbox="allow-scripts"/);
assert.doesNotMatch(shellText,/allow-same-origin/);
assert.equal(assetReads,0);
const view=await req('/console-view/home',authH);
assert.equal(view.status,200);
const vCsp=view.headers.get('Content-Security-Policy');
assert.match(vCsp,/sandbox allow-scripts/);
assert.match(vCsp,/frame-ancestors 'self'/);
assert.match(vCsp,/connect-src blob:;/);
assert.equal(view.headers.get('Cache-Control'),'private,no-store');
assert.equal(await view.text(),'<title>Fleet fixture only</title>');
assert.equal((await req('/console-view/devices?view=mobile',authH)).status,200);
assert.equal((await req('/console-view/home?path=/private.html',authH)).status,404);
assert.equal(assetReads,2);
const oldExpiry=cfg.PILOT_EXPIRES;
cfg.PILOT_EXPIRES=new Date(Date.now()-60e3).toISOString();
for(const path of ['/console','/console-view','/__fleet_pages/home.html','/api/v1/status']){
 assert.equal((await req(path,authH)).status,410);
}
cfg.PILOT_EXPIRES=oldExpiry;
assert.equal(assetReads,2);

const {runInNewContext}=await import('node:vm');
let onMessage;
let calls=[];
let results=[];
const source={postMessage:(m,target)=>results.push({m,target})};
runInNewContext(shellText.match(/<script>([\s\S]*?)<\/script>/)[1],{
 document:{getElementById:()=>({contentWindow:source})},
 window:{addEventListener:(_,f)=>{onMessage=f}},
 Set, Number, Object, JSON, AbortSignal,
 fetch:async (url,init)=>{calls.push([url,init]);return {status:200,json:async()=>({status:{stock:10}})}}
});
const request=(part,s=source,o='null')=>onMessage({source:s,origin:o,data:{fleetTransport:'v1',type:'request',id:1,method:'GET',path:'/status',...part}});
await request({},{});await request({},source,'https://test.example');
assert.equal(calls.length,0);
await request({path:'/stock',method:'POST',body:{set:30}});
assert.equal(results.at(-1).m.http,400);assert.equal(calls.length,0);
await request({path:'https://else.example'});
assert.equal(results.at(-1).m.http,404);assert.equal(calls.length,0);
await request({path:'/events?limit=30'});
assert.equal(calls[0][0],'/api/v1/events?limit=30');
assert.equal(calls[0][1].credentials,'same-origin');
assert.equal(results.at(-1).m.data.status.stock,10);
assert.equal(results.at(-1).target,'*');
await request({path:'/press',method:'POST',body:{key:'back',ms:300}});
assert.equal(calls[1][0],'/api/v1/press');
assert.equal(calls[1][1].body,'{"key":"back","ms":300}');
await request({path:'/press',method:'POST',body:{key:'back',ms:300,other:true}});
assert.equal(results.at(-1).m.http,400);
assert.equal(calls.length,2);
console.log('PASS: secure shell and opaque sandbox, authenticated asset routing, no direct asset bypass, expiry, bridge source and path allowlists');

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
assert.match(ev[0].r,/未確認/);assert.equal(ev[0].id,job.id);assert.equal(ev[1].id,job.id);
let snapPromise=req('/api/v1/screen.png',{headers:{Cookie:auth,'Sec-Fetch-Site':'same-origin'}});
await new Promise(r=>setTimeout(r,5));
const capture=(await(await device(msg,{state})).json()).command;
assert.equal(capture.kind,'screen');
const fixture=Buffer.alloc(45);fixture.set([137,80,78,71,13,10,26,10]);fixture.writeUInt32BE(1024,16);fixture.writeUInt32BE(1280,20);fixture.write('IEND',37,'ascii');
await device(msg,{state,result:{id:capture.id,result:'screen_captured',png:fixture.toString('base64')}});
const shot=await snapPromise;
assert.equal(shot.status,200);assert.equal(shot.headers.get('Content-Type'),'image/png');
console.log('PASS: signed enrollment, state, auth, origin, duplicate rejection, scoped one-shot commands, screenshot response');

const hidPath='/api/v1/hidauto';
const getStatus=async()=>(await req('/api/v1/status',authH)).json();
const getEvents=async()=>(await req('/api/v1/events',authH)).json();
const poll=async(state,result)=>(await device(msg,{state,result})).json();
const agent={...state,capabilities:{hidAuto:true},status:{...state.status,sale:'idle',pending:false,credit:0,menu:false,hidAuto:false}};
const change=(status)=>({...agent,status:{...agent.status,...status}});
assert.equal((await getStatus()).hidAutoCapable,false);
assert.equal((await post(hidPath,{enabled:true})).status,409);
assert.equal((await post(hidPath,{enabled:'true'})).status,400);
assert.equal((await post(hidPath,{enabled:true,extra:true})).status,400);
assert.equal((await post(hidPath,{enabled:true},'https://else.example')).status,403);
assert.equal((await req(hidPath,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"enabled":true}'})).status,401);
assert.equal((await req(hidPath,authH)).status,404);
assert.equal((await post(hidPath+'?extra=1',{enabled:true})).status,403);
for(const reading of [change({sale:'waiting'}),change({pending:true}),change({credit:1}),change({menu:true}),change({ram:'A001'}),change({valid:0}),change({credit:null}),{...agent,age:5000},{...agent,capabilities:{hidAuto:1}}]){
 assert.equal((await poll(reading)).command,null);
 assert.equal((await getStatus()).hidAutoCapable,false);
 assert.equal((await post(hidPath,{enabled:true})).status,409);
}
assert.equal((await poll(agent)).command,null);
assert.equal((await getStatus()).hidAutoCapable,true);
const abandoned=await post(hidPath,{enabled:true});
assert.equal(abandoned.status,202);
const abandonedId=(await abandoned.json()).id;
assert.equal((await post(hidPath,{enabled:false})).status,429);
assert.equal((await poll(change({menu:true}))).command,null);
assert.equal((await poll(agent)).command,null);
assert.equal((await getEvents()).events[0].id,abandonedId);
assert.equal((await getEvents()).events[0].t,'res');
for(const enabled of [true,false]){
 const ack=await post(hidPath,{enabled});
 assert.equal(ack.status,202);
 const requested=(await ack.json()).id;
 const dispatch=(await poll(agent)).command;
 assert.deepEqual(Object.keys(dispatch).sort(),['enabled','expiresAt','id','kind']);
 assert.equal(dispatch.kind,'hidauto');
 assert.equal(dispatch.enabled,enabled);
 assert.equal(dispatch.id,requested);
 assert.ok(dispatch.expiresAt>Date.now()&&dispatch.expiresAt<=Date.now()+5000);
 assert.equal((await poll(agent)).command,null);
 assert.equal((await poll(agent,{id:requested,result:enabled?'usb_sent':'not_idle'})).command,null);
 const audit=(await getEvents()).events;
 assert.equal(audit[0].t,'res');
 assert.equal(audit[0].id,requested);
 assert.equal(audit[1].id,requested);
}
await request({path:'/hidauto',method:'POST',body:{enabled:false}});
assert.equal(calls.at(-1)[0],'/api/v1/hidauto');
assert.equal(calls.at(-1)[1].body,'{"enabled":false}');
const numFetches=calls.length;
await request({path:'/hidauto',method:'POST',body:{enabled:'true'}});
assert.equal(calls.length,numFetches);
assert.equal(results.at(-1).m.http,400);
console.log('PASS: strict HIDAUTO permission, capability, live idle requirements, dispatch recheck, one-shot, correlated audit and view bridge');

const relay0={...agent,capabilities:{...agent.capabilities,stock:true,pause:true,done:true,events:true,configRead:true},
 status:{...agent.status,fw:'0.4',sale:'idle',paused:true,gate:false,storage:true,counted:true,audit:false,reconcile:false,doneMs:30000,stock:12,boot:2,mono:5000},
 deviceEvents:[{t:'ev',ev:'sale',boot:2,seq:14,mono:4500,phone:Date.now(),stock:12,ip:'private',detail:'private'}, {t:'ev',ev:'private'}, {t:'res',cmd:'DONE',r:'OK',phone:Date.now()}]};
const relay=(s)=>({...relay0,status:{...relay0.status,...s}});
assert.equal((await post('/api/v1/pause',{paused:true})).status,409);
assert.equal((await poll(relay0)).command,null);
assert.deepEqual((await getStatus()).relayCapabilities,{stock:true,pause:true,done:true,events:true,configRead:true});
const config=await(await req('/api/v1/config',authH)).json();
assert.deepEqual(config,{config:{paused:true,doneMs:30000,hidAuto:false}});
const parsedEvents=await getEvents();
assert.equal(parsedEvents.deviceEventsAvailable,true);
assert.deepEqual(parsedEvents.deviceEvents.map(x=>x.ev||x.cmd),['sale','DONE']);
assert.ok(!JSON.stringify(parsedEvents.deviceEvents).includes('private'));
for(const bad of [{set:1},{add:0,expectedStock:12},{add:9999,expectedStock:12},{add:1,set:2,expectedStock:12}]){
 assert.equal((await post('/api/v1/stock',bad)).status,400);
}
for(const bad of [relay({menu:true}),relay({paused:false}),relay({gate:true}),relay({storage:false}),relay({stock:13}),{...relay0,age:5000}]){
 assert.equal((await poll(bad)).command,null);
 assert.equal((await post('/api/v1/stock',{set:1,expectedStock:12})).status,409);
}
assert.equal((await poll(relay0)).command,null);
const stale=await (await post('/api/v1/stock',{add:3,expectedStock:12})).json();
assert.equal((await poll(relay({stock:13}))).command,null);
assert.equal((await getEvents()).events[0].id,stale.id);
assert.equal((await getEvents()).events[0].result,'stale_stock');
assert.equal((await poll(relay0)).command,null);
for(const [kind,payload] of [['stock',{set:20,expectedStock:12}],['stock',{add:3,expectedStock:12}],['pause',{paused:false}],['done',{seconds:60}]]){
 const a=await post('/api/v1/'+kind,payload);assert.equal(a.status,202);
 const {id}=await a.json(), command=(await poll(relay0)).command;
 assert.equal(command.kind,kind);assert.equal(command.id,id);
 for(const k in payload)assert.equal(command[k],payload[k]);
 assert.equal((await poll(relay0)).command,null);
 await poll(relay0,{id,result:'usb_sent'});
 assert.match((await getEvents()).events[0].r,/未確認/);
}
console.log('PASS: relay capabilities, typed quantity/pause/DONE guards, rejection when idle or quantity changes, private separate device history, and no readback inferred from USB handoff');

const profilePath='/api/v1/lane-profile';
const initialProfile={productName:null,capacity:null,revision:0};
const getProfile=async()=>(await req(profilePath,authH)).json();
const saveProfile=(v,from=origin)=>post(profilePath,v,from);
const operatorProfile={productName:'  レーン試験  ',capacity:30,expectedRevision:0};
assert.equal((await req(profilePath)).status,401);
assert.equal((await req(profilePath,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(operatorProfile)})).status,401);
assert.equal((await saveProfile(operatorProfile,'https://outside.example')).status,403);
assert.equal((await req(profilePath+'?x=1',authH)).status,404);
assert.deepEqual(await getProfile(),{ok:true,profile:initialProfile});
for(const bad of [{...operatorProfile,capacity:0},{...operatorProfile,capacity:8.5},{...operatorProfile,capacity:10000},{...operatorProfile,productName:'x'.repeat(49)},{...operatorProfile,productName:'bad\nname'},{...operatorProfile,expectedRevision:null},{...operatorProfile,cabinet:'other'},{productName:'missing'}])
 assert.equal((await saveProfile(bad)).status,400);
const beforeProfileWrite=await st.get('pilot-v1');
const saved=await saveProfile(operatorProfile);
assert.equal(saved.status,200);
assert.deepEqual((await saved.json()).profile,{productName:'レーン試験',capacity:30,revision:1});
assert.deepEqual((await getProfile()).profile,{productName:'レーン試験',capacity:30,revision:1});
assert.deepEqual(await st.get('pilot-v1'),beforeProfileWrite,'display metadata writes nothing to cabinet state or command queue');
assert.equal(await st.get('pilot-ui-lane-M01-1-v1'),undefined);
assert.equal((await profileStorage.get('pilot-ui-lane-M01-1-v1')).capacity,30);
assert.equal((await saveProfile({productName:null,capacity:null,expectedRevision:0})).status,409);
assert.equal((await poll(relay0)).command,null);
assert.deepEqual((await getProfile()).profile,{productName:'レーン試験',capacity:30,revision:1},'device heartbeats do not overwrite profile');
assert.equal((await saveProfile({productName:'レーン試験',capacity:30,expectedRevision:1})).status,200);
assert.equal((await getProfile()).profile.revision,1);
assert.equal((await saveProfile({productName:'',capacity:null,expectedRevision:1})).status,200);
assert.deepEqual((await getProfile()).profile,{productName:null,capacity:null,revision:2});
console.log('PASS: authenticated lane profile, same-origin saved display metadata, revisions, clearing, and no cabinet mutations');

const admin=(path)=>req(path,{headers:{Cookie:auth}});
const v2post=(p,b)=>req(p,{method:'POST',headers:{Cookie:auth,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(b)});
const fleet=async()=> (await (await admin('/api/v2/fleet')).json()).machines;
const list=Array.from({length:5},(_,i)=>{
 const id='M-0'+(i+2), code=('new-'+id+'-').padEnd(40,String(i+2));
 return {id,name:'筐体 '+id,store:i<2?'A':'B',enrollmentHash:createHash('sha256').update(code).digest('hex'),enrollmentUntil:new Date(Date.now()+300000).toISOString(),code,key:generateKeyPairSync('ec',{namedCurve:'P-256'})};
});
const cfgFleet=()=>JSON.stringify(list.map(({code,key,...row})=>row));
cfg.FLEET_CABINETS=cfgFleet();
assert.equal((await req('/fleet')).status,303);
assert.equal((await req('/api/v2/fleet')).status,401);
assert.equal((await admin('/fleet')).status,200);
assert.equal(await (await admin('/internal/fleet-card')).status,404);
assert.equal((await fleet()).filter(m=>m.state==='waiting').length,5);
const [a2,a3]=list;
const pubOf=r=>r.key.publicKey.export({format:'der',type:'spki'}).toString('base64');
const path=(r,suffix)=>'/device/v2/'+r.id+'/'+suffix;
assert.equal((await device(path(a2,'claim'),{pub:pubOf(a2)},a2.key.privateKey,null,'bogus',{'X-Fleet-Enroll-Allowed':'1'})).status,401);
assert.equal((await device(path(a3,'claim'),{pub:pubOf(a2)},a2.key.privateKey,null,a2.code)).status,401);
for (let i=0;i<list.length;i++) {
 const r=list[i], signing=r.key.privateKey;
 assert.equal((await device(path(r,'messages'),{state},signing)).status,401);
 assert.equal((await device(path(r,'claim'),{pub:pubOf(r)},signing,null,r.code)).status,200);
 assert.equal((await fleet()).find(m=>m.id===r.id).state,'waiting');
 const local={connected:true,age:5,status:{ram:String(i+2).padStart(4,'0'),valid:15,display:'enabled',stock:i+1,counted:true,ip:'not shared'}};
 const out=await device(path(r,'messages'),{state:local},signing);
 assert.equal(out.status,200);assert.equal((await out.json()).command,null);
 if(i===2||i===4){
  const visible=(await fleet()).filter(m=>m.state==='online');
  assert.equal(visible.length,i+2);
  assert.deepEqual(visible.slice(1).map(m=>m.stock),Array.from({length:i+1},(_,j)=>j+1));
  assert.ok(visible.every(m=>!('ip' in m)&&!('enrollmentHash' in m)));
 }
}
assert.equal((await device(path(a3,'messages'),{state},a2.key.privateKey)).status,401);
assert.equal((await v2post('/api/v2/fleet/M-02/stock',{stock:3})).status,404);
assert.equal((await admin('/api/v2/fleet/M-02/screen.png')).status,404);
const stateForV2={connected:true,age:0,status:{ram:'0002',valid:15,display:'enabled',stock:2,counted:true}};
const readV2=async()=> (await fleet()).find(m=>m.id===a2.id);
assert.equal((await device(path(a2,'messages'),{state:{...stateForV2,connected:false}},a2.key.privateKey)).status,200);
assert.deepEqual([ (await readV2()).state, (await readV2()).stock, (await readV2()).ram ],['stale',null,null]);
assert.equal((await device(path(a2,'messages'),{state:{...stateForV2,status:{...stateForV2.status,counted:false,display:'disabled'}}},a2.key.privateKey)).status,200);
assert.deepEqual([ (await readV2()).state, (await readV2()).stock, (await readV2()).ram ],['online',null,null]);
assert.equal((await device(path(a2,'messages'),{state:stateForV2},a2.key.privateKey)).status,200);
assert.deepEqual([ (await readV2()).stock, (await readV2()).ram ],[2,'0002']);
list[0].enrollmentUntil=new Date(Date.now()-1000).toISOString();cfg.FLEET_CABINETS=cfgFleet();
assert.equal((await device(path(a2,'claim'),{pub:pubOf(a2)},a2.key.privateKey,null,a2.code)).status,200);
assert.equal((await device(path(a2,'claim'),{pub:pubOf(a3)},a3.key.privateKey,null,a2.code)).status,409);
assert.equal((await device(path(a2,'messages'),{state:{...state,age:4999}},a2.key.privateKey)).status,200);
const fixed=Date.now;
try {const t=Date.now();Date.now=()=>t+6000;const m=(await fleet()).find(m=>m.id===a2.id);assert.equal(m.state,'stale');assert.equal(m.stock,null)}finally{Date.now=fixed}
cfg.FLEET_CABINETS='broken';
assert.equal((await admin('/api/v2/fleet')).status,503);
assert.equal((await admin('/api/v1/status')).status,200);
console.log('PASS: four/six signed cabinets, old route retained, stale/isolated telemetry, no v2 write or screen commands');

const large=Array.from({length:63},(_,i)=>{
 const id='M-'+String(i===62?100:i+2).padStart(2,'0');
 const code='enrollment-for-scaled-fleet-'+id;
 return {id,name:'筐体 '+id,store:i<29?'西店':'東店',enrollmentHash:createHash('sha256').update(code).digest('hex'),enrollmentUntil:new Date(Date.now()+290000).toISOString(),code};
});
for(let i=0;i<3;i++)cfg[i===0?'FLEET_CABINETS':'FLEET_CABINETS_'+(i+1)]=JSON.stringify(large.slice(i*21,(i+1)*21).map(({code,...r})=>r));
requestedCabinets.length=0;
const firstPage=await (await admin('/api/v2/fleet')).json();
assert.deepEqual([firstPage.total,firstPage.machines.length,firstPage.pages],[64,24,3]);
assert.equal(new Set(requestedCabinets).size,24);
assert.equal(requestedCabinets.length,24);
const targets=firstPage.stores;
assert.ok(targets.includes('東店')&&targets.includes('西店'));
const storePage=await (await admin('/api/v2/fleet?page=2&store='+encodeURIComponent('東店'))).json();
assert.equal(storePage.matched,34);
assert.equal(storePage.machines.length,10);
assert.ok(storePage.machines.every(r=>r.store==='東店'));
assert.equal(new Set([...firstPage.machines,...storePage.machines].map(m=>m.id)).size,34);
const last=large.at(-1); const k=generateKeyPairSync('ec',{namedCurve:'P-256'});
assert.equal((await device(path(last,'claim'),{pub:pubOf({key:k})},k.privateKey,null,last.code)).status,200);
assert.equal((await device(path(last,'messages'),{state:{connected:true,age:0,status:{ram:'0100',stock:7,counted:true,display:'enabled',valid:15}}},k.privateKey)).status,200);
const page3=await (await admin('/api/v2/fleet?page=3')).json();
assert.equal(page3.machines.length,16);
assert.deepEqual(page3.machines.at(-1),{id:'M-100',store:'東店',name:'筐体 M-100',state:'online',stock:7,ram:'0100'});
assert.equal((await admin('/api/v2/fleet?page=0')).status,400);
cfg.FLEET_CABINETS_4=JSON.stringify([(({code,...r})=>r)(last)]);
assert.equal((await admin('/api/v2/fleet?page=1')).status,503);
assert.equal((await admin('/api/v1/status')).status,200);
console.log('PASS: 64 configured cabinets, paged reads only, store filter across pages, M-100 signed enrollment, duplicate rejected across shards');
delete cfg.FLEET_CABINETS_4;
const assets=new Map(), baseWall='/api/v2/signage';
globalThis.FixedLengthStream=class {
 constructor(length){let size=0;const {readable,writable}=new TransformStream({
  transform(b,c){size+=b.length;if(size>length)throw Error('length exceeded');c.enqueue(b)},
  flush(){if(size!==length)throw Error('incomplete')}
 });this.readable=readable;this.writable=writable}
};
cfg.WALL_MEDIA={put:async(k,b,o)=>{
 const buffer=b instanceof ReadableStream?new Uint8Array(await new Response(b).arrayBuffer()):new Uint8Array(b);
 if(o.sha256!==createHash('sha256').update(buffer).digest('hex'))throw Error('bad checksum');
 assets.set(k,buffer);return {size:buffer.length};
},head:async k=>assets.has(k)?{size:assets.get(k).length}:null,
 get:async k=>assets.has(k)?{size:assets.get(k).length,body:assets.get(k)}:null};
const securePost=(p,b)=>req(p,{method:'POST',headers:{Origin:origin,Cookie:auth,'Content-Type':'application/json'},body:JSON.stringify(b)});
const unsigned=await req('/signage');assert.equal(unsigned.status,303);
assert.equal((await admin('/signage')).status,200);
assert.equal((await req(baseWall+'/upload',{method:'POST'})).status,401);
assert.equal((await req(baseWall+'/upload',{method:'POST',headers:{Origin:'https://outside.example',Cookie:auth}})).status,403);
const mediaBytes=Buffer.from('0000ftyp0000media');
const upload=await req(baseWall+'/upload',{method:'POST',headers:{Cookie:auth,Origin:origin,'Content-Type':'video/mp4','Content-Length':mediaBytes.length},body:mediaBytes});
assert.equal(upload.status,201);
const asset=await upload.json();
assert.deepEqual(asset,{sha256:createHash('sha256').update(mediaBytes).digest('hex'),bytes:mediaBytes.length});
const qCabinet='M-07', qKey=generateKeyPairSync('ec',{namedCurve:'P-256'});
const issue=async()=>{const r=await securePost(baseWall+'/provision',{cabinet:qCabinet});assert.equal(r.status,201);return r.json()};
const issue1=await issue(), issue2=await issue();
const qr=new URL(issue2.qr);
assert.equal(qr.protocol,'gachafleet:');assert.equal(qr.hostname,'enroll');
assert.equal(qr.searchParams.get('cabinet'),qCabinet);assert.equal(qr.searchParams.get('url'),origin);
assert.equal(qr.searchParams.get('expires'),String(issue2.expiresAt));assert.match(issue2.qrSvg,/<svg/);
const qrClaim=path({id:qCabinet},'claim'), qBody={pub:pubOf({key:qKey})};
assert.equal((await device(qrClaim,qBody,qKey.privateKey,null,issue1.code)).status,401);
assert.equal((await device(qrClaim,qBody,qKey.privateKey,null,issue2.code)).status,200);
assert.equal((await device(qrClaim,qBody,qKey.privateKey,null,'')).status,200);
assert.equal((await device(qrClaim,{pub:pubOf(a2)},a2.key.privateKey,null,issue2.code)).status,409);
assert.equal((await securePost(baseWall+'/provision',{cabinet:qCabinet})).status,409);
const expiredKey=generateKeyPairSync('ec',{namedCurve:'P-256'});
const expired=await (await securePost(baseWall+'/provision',{cabinet:'M-08'})).json();
try{
 const t=Date.now();Date.now=()=>t+301000;
 assert.equal((await device(path({id:'M-08'},'claim'),{pub:pubOf({key:expiredKey})},expiredKey.privateKey,null,expired.code)).status,401);
}finally{Date.now=fixed}
const members=Array.from({length:6},(_,i)=>({id:'M-0'+(i+2),cols:2,rows:3,col:i%2,row:Math.floor(i/2)}));
const plan={...asset,members,epochMs:Date.now()+32000,durationMs:3000,expectedRevision:0};
assert.equal((await securePost(baseWall,{...plan,members:members.map((m,i)=>i===1?{...m,col:0}:m)})).status,400);
assert.equal((await securePost(baseWall,{...plan,epochMs:Date.now()-1000})).status,400);
assert.equal((await securePost(baseWall,plan)).status,201);
assert.equal((await securePost(baseWall,plan)).status,409);
const devices=[...list.map(x=>({id:x.id,key:x.key})),{id:qCabinet,key:qKey}];
function signedMedia(p,key,nonce=null){
 const ts=String(Date.now()),n=nonce||String(++i).padStart(32,'0');
 const h=createHash('sha256').update('').digest('hex');
 const proof=sign('sha256',Buffer.from(['fleet-pilot-v1','test.example',p,ts,n,h].join('\n')),key).toString('base64');
 return req(p,{headers:{'X-Fleet-Time':ts,'X-Fleet-Nonce':n,'X-Fleet-Signature':proof}});
}
for(const [j,d] of devices.entries()){
 const r=await device(path(d,'messages'),{state},d.key.privateKey);
 const b=await r.json();
 assert.equal(r.status,200);assert.equal(b.command,null);assert.ok(Number.isSafeInteger(b.serverTime));
 assert.deepEqual(b.signage,{cabinet:d.id,revision:1,...asset,epochMs:plan.epochMs,durationMs:3000,cols:2,rows:3,col:j%2,row:Math.floor(j/2),downloadPath:path(d,'media/'+asset.sha256)});
 assert.equal((await req(b.signage.downloadPath)).status,401);
 assert.equal((await signedMedia(b.signage.downloadPath,expiredKey.privateKey)).status,401);
 const got=await signedMedia(b.signage.downloadPath,d.key.privateKey);
 assert.equal(got.status,200);assert.equal(got.headers.get('cache-control'),'private,no-store');
 assert.deepEqual(Buffer.from(await got.arrayBuffer()),mediaBytes);
 assert.equal((await signedMedia(path(d,'media/'+'0'.repeat(64)),d.key.privateKey)).status,404);
}
const replayNonce='b'.repeat(32), replayPath=path(a2,'media/'+asset.sha256);
assert.equal((await signedMedia(replayPath,a2.key.privateKey,replayNonce)).status,200);
assert.equal((await signedMedia(replayPath,a2.key.privateKey,replayNonce)).status,409);
assert.equal((await admin('/internal/wall/plan')).status,404);
assert.equal((await req('/'+asset.sha256)).status,404);
assert.equal((await device(path(last,'messages'),{state},k.privateKey).then(r=>r.json())).signage,null);
assert.equal((await device(msg,{state}).then(r=>r.json())).signage,undefined);
console.log('PASS: private upload, atomic six-cabinet wall publication, signed device downloads, nonce replay and scope, one-use/rotating/expired provisioning, unchanged M-01');
const largeMedia=Buffer.alloc(1048577);largeMedia.write('ftyp',4);
const largeHeaders={Cookie:auth,Origin:origin,'Content-Type':'video/mp4','Content-Length':largeMedia.length};
const uploadLarge=(headers)=>req(baseWall+'/upload',{method:'POST',headers,body:largeMedia});
assert.equal((await uploadLarge(largeHeaders)).status,400);
assert.equal((await uploadLarge({...largeHeaders,'X-Wall-SHA256':'a'.repeat(64)})).status,400);
const largeSha=createHash('sha256').update(largeMedia).digest('hex');
const largeResult=await uploadLarge({...largeHeaders,'X-Wall-SHA256':largeSha});
assert.equal(largeResult.status,201);
assert.deepEqual(await largeResult.json(),{sha256:largeSha,bytes:largeMedia.length});
assert.equal((await uploadLarge({...largeHeaders,'Content-Length':String(64*1024*1024+1),'X-Wall-SHA256':largeSha})).status,413);
console.log('PASS: fixed-length R2 stream, mismatch rejected, explicit 64 MiB cap');
const effectBytes=Buffer.from('0000ftyppayment0000000000');
const effectUpload=await req(baseWall+'/upload',{method:'POST',headers:{Cookie:auth,Origin:origin,'Content-Type':'video/mp4','Content-Length':effectBytes.length},body:effectBytes});
assert.equal(effectUpload.status,201);
const effectAsset=await effectUpload.json(),effectApi=baseWall+'/effects';
const effectPayload={kind:'paymentApproved',sha256:effectAsset.sha256,durationMs:1700,members:[a2.id],expectedRevision:0};
assert.equal((await securePost(effectApi,{...effectPayload,members:['M-01']})).status,400);
assert.equal((await securePost(effectApi,effectPayload)).status,201);
assert.equal((await securePost(effectApi,effectPayload)).status,409);
assert.equal((await securePost(effectApi,{...effectPayload,kind:'dispensing',members:[a3.id]})).status,201);
const effectsA=await device(path(a2,'messages'),{state},a2.key.privateKey).then(r=>r.json());
const effectsB=await device(path(a3,'messages'),{state},a3.key.privateKey).then(r=>r.json());
assert.equal(effectsA.signage.sha256,asset.sha256);
assert.equal(effectsA.effects.dispensing,null);
assert.equal(effectsB.effects.paymentApproved,null);
assert.deepEqual(effectsA.effects.paymentApproved,{...effectAsset,cabinet:a2.id,revision:1,durationMs:1700,downloadPath:path(a2,'media/'+effectAsset.sha256)});
assert.equal(effectsB.effects.dispensing.sha256,effectAsset.sha256);
assert.deepEqual(Buffer.from(await (await signedMedia(effectsA.effects.paymentApproved.downloadPath,a2.key.privateKey)).arrayBuffer()),effectBytes);
assert.equal((await signedMedia(path({id:qCabinet},'media/'+effectAsset.sha256),qKey.privateKey)).status,404);
assert.equal((await securePost(effectApi,{kind:'paymentApproved',expectedRevision:1,sha256:null})).status,201);
assert.equal((await signedMedia(effectsA.effects.paymentApproved.downloadPath,a2.key.privateKey)).status,404);
assert.equal((await signedMedia(effectsB.effects.dispensing.downloadPath,a3.key.privateKey)).status,200);
console.log('PASS: independent payment and dispensing effects, unchanged wall schedule, assignment REVOKE, stale revisions and M-01 isolation');
