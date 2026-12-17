import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync,readFileSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createFleetLab } from '../server.mjs';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const adminPass='test-admin-1234',opPass='test-oper-1234',viewerPass='test-view-1234';
async function start(t, opts={}){
 const f=createFleetLab({password:adminPass,operatorPassword:opPass,viewerPassword:viewerPass,...opts});
 f.server.listen(0,'127.0.0.1'); await once(f.server,'listening');t.after(()=>{f.server.closeAllConnections();f.server.close()});
 const origin='http://127.0.0.1:'+f.server.address().port;
 const call=async(path,b,cookie,originValue=origin)=>{
  const init={headers:{...(cookie?{cookie}:{})}};
  if(b!==undefined){init.method='POST';init.headers.origin=originValue;init.headers['content-type']='application/json';init.body=JSON.stringify(b);}
  const r=await fetch(origin+path,init);
  const data=r.headers.get('content-type').startsWith('application/json')?await r.json():await r.text();
  return {status:r.status,data,headers:r.headers};
 };
 const login=async p=>{const r=await call('/api/login',{password:p});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
 return {f,origin,call,login};
}
const op=(n,kind,expectedRev,value)=>({opId:'id-'+String(n).padStart(21,'0'),kind,expectedRev,value});
test('QR and manual enroll two separate machines; inventory confirmed only on ack; shared across both app paths',async t=>{
 const {call,login,origin}=await start(t);
 const a=await login(adminPass),o=await login(opPass);
 const c=await call('/api/enrollment',{store:'駅前',name:'青ガチャ'},a);assert.equal(c.status,201);
 assert.match(c.data.png,/^data:image\/png;base64,/);assert.match(c.data.code,/^[A-F0-9]{10}$/);
 const pixel=PNG.sync.read(Buffer.from(c.data.png.split(',')[1],'base64')); const decoded=jsQR(new Uint8ClampedArray(pixel.data),pixel.width,pixel.height); assert.equal(decoded?.data,c.data.link); const link=new URL(c.data.link);assert.equal(link.origin,origin);assert.equal(link.pathname,'/claim');const token=link.hash.split('=')[1];
 assert.equal((await call('/api/enrollment/claim',{token,deviceCode:'LAB-ETV-01'},a)).status,201);
 assert.equal((await call('/api/enrollment/claim',{token,deviceCode:'LAB-ETV-02'},a)).data.error,'code_unavailable');
 const b=await call('/api/enrollment',{store:'港モール',name:'赤ガチャ'},a);
 assert.equal((await call('/api/enrollment/claim',{manual:b.data.code,deviceCode:'LAB-ETV-02'},a)).status,201);
 assert.deepEqual((await call('/api/fleet',undefined,o)).data.machines.map(m=>[m.view,m.stock]),[['waiting',null],['waiting',null]]);
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(1,'stock_set',0,3),o)).data.error,'offline');
 await call('/api/fleet/DEMO-01/heartbeat',{},a);await call('/api/fleet/DEMO-02/heartbeat',{},a);
 const request=op(2,'stock_set',1,4);assert.equal((await call('/api/fleet/DEMO-01/ops',request,o)).status,202);
 assert.equal((await call('/api/fleet/DEMO-01/ops',request,o)).status,202);
 assert.equal((await call('/api/fleet/DEMO-01/ops',{...request,value:5},o)).data.error,'operation_id_conflict');
 assert.equal((await call('/api/fleet/DEMO-02/ack',{opId:request.opId},a)).status,404);
 assert.deepEqual((await call('/api/fleet',undefined,o)).data.machines.map(m=>m.stock),[2,6]);
 const ack=await call('/api/fleet/DEMO-01/ack',{opId:request.opId},a);assert.equal(ack.data.status,'confirmed');
 assert.deepEqual((await call('/api/fleet',undefined,a)).data.machines.map(m=>[m.stock,m.a007]),[[4,null],[6,null]]);
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(3,'stock_set',1,5),o)).data.error,'stale_revision');
 assert.match((await call('/console')).data,/FleetConsole Lab/);
 assert.equal((await call('/inventory')).status,200);
 assert.match((await call('/app.webmanifest')).headers.get('content-type'),/manifest/);
});
test('session roles and origin isolation prevent writes, wrong-device acknowledgments and over-capacity stock',async t=>{
 const {call,login}=await start(t);const a=await login(adminPass),o=await login(opPass),v=await login(viewerPass);
 assert.equal((await call('/api/fleet')).status,401);
 assert.equal((await call('/api/enrollment',{store:'s',name:'n'},o)).status,403);
 assert.equal((await call('/api/enrollment',{store:'s',name:'n'},a,'https://untrusted.invalid')).status,403);
 const b=await call('/api/enrollment',{store:'s',name:'n'},a);
 await call('/api/enrollment/claim',{manual:b.data.code,deviceCode:'LAB-ETV-01'},a);
 await call('/api/fleet/DEMO-01/heartbeat',{},a);
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(4,'stock_add',1,9),o)).data.error,'invalid_stock');
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(5,'stock_add',1,1),v)).status,403);
 const resume=op(6,'resume',1);await call('/api/fleet/DEMO-01/ops',resume,o);await call('/api/fleet/DEMO-01/ack',{opId:resume.opId},a);
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(7,'stock_set',2,3),o)).data.error,'stop_reception_first');
 assert.equal((await call('/api/fleet/DEMO-01/heartbeat',{},o)).status,403);
});
test('expiration, offline states and short-lived simulation screenshot',async t=>{
 let n=1800000000000;const {call,login}=await start(t,{now:()=>n});const a=await login(adminPass);
 const e=await call('/api/enrollment',{store:'s',name:'n'},a);n+=301000;
 assert.equal((await call('/api/enrollment/claim',{manual:e.data.code,deviceCode:'LAB-ETV-01'},a)).data.error,'code_unavailable');
 const b=await call('/api/enrollment',{store:'s',name:'n'},a);
 await call('/api/enrollment/claim',{manual:b.data.code,deviceCode:'LAB-ETV-02'},a);await call('/api/fleet/DEMO-01/heartbeat',{},a);
 const p=op(8,'stock_add',1,1);await call('/api/fleet/DEMO-01/ops',p,a);n+=26000;
 assert.equal((await call('/api/fleet',undefined,a)).data.operations[0].status,'unknown');
 assert.equal((await call('/api/fleet/DEMO-01/ops',op(81,'stock_add',1,1),a)).data.error,'pending_operation');
 assert.equal((await call('/api/fleet/DEMO-01/ack',{opId:p.opId},a)).data.status,'not_applied');
 assert.equal((await call('/api/fleet',undefined,a)).data.machines[0].stock,6);
 const shot=op(9,'screen',1);await call('/api/fleet/DEMO-01/ops',shot,a);await call('/api/fleet/DEMO-01/ack',{opId:shot.opId},a);
 assert.equal((await call('/api/fleet',undefined,a)).data.machines[0].screen.led,'0002');n+=30100;
 assert.equal((await call('/api/fleet',undefined,a)).data.machines[0].screen,null);
 await call('/api/fleet/DEMO-01/heartbeat',{disconnect:true},a);
 const m=(await call('/api/fleet',undefined,a)).data.machines[0];assert.equal(m.view,'offline');assert.equal(m.stock,null);
});
test('lab test files are static and no production URL or direct device endpoint is configured',async t=>{
 const {call}=await start(t);
 assert.equal((await call('/app.js')).status,200);assert.equal((await call('/jsqr.js')).status,200);
 const txt=readFileSync(join(root,'server.mjs'),'utf8');assert.doesNotMatch(txt,/workers\.dev|192\.168\./);
 assert.equal((await call('/device/v1/messages',{})).status,401);
});

test('lost cabinet receipt survives restart, count-only telemetry cannot settle it, older receipt cannot roll stock back',async t=>{
 let n=1800000000000;const dataFile=join(mkdtempSync(join(tmpdir(),'fleet-v02-')),'state.json');
 const opts={now:()=>n,dataFile};const first=await start(t,opts);const a=await first.login(adminPass);
 const q='/api/fleet/DEMO-01/', q2='/api/fleet/DEMO-02/';
 for(let i=1;i<=2;i++){const code=(await first.call('/api/enrollment',{store:'s',name:'sim'+i},a)).data.code;
  await first.call('/api/enrollment/claim',{manual:code,deviceCode:'LAB-ETV-0'+i},a);
  await first.call((i===1?q:q2)+'heartbeat',{},a);}
 const change=op(71,'stock_add',1,1);
 assert.equal((await first.call(q+'ops',change,a)).status,202);
 assert.equal((await first.call(q+'ack',{opId:change.opId,lose:true},a)).data.status,'pending');
 assert.equal((await first.call(q+'ack',{opId:change.opId,lose:true},a)).data.status,'pending');
 assert.equal(first.f.fleet.state.mock['DEMO-01'].stock,3);
 assert.equal((await first.call('/api/fleet',undefined,a)).data.machines[0].stock,2);
 await first.call(q+'dispense',{},a);
 n+=26000;
 const before=(await first.call('/api/fleet',undefined,a)).data;
 assert.deepEqual([before.machines[0].stock,before.machines[0].rev,before.machines[0].uncertain],[2,3,true]);
 assert.equal(before.operations[0].status,'unknown');assert.equal(before.operations[0].receipt,undefined);
 first.f.server.closeAllConnections();await new Promise(resolve=>first.f.server.close(resolve));
 const second=await start(t,opts),b=await second.login(adminPass);
 assert.equal((await second.call(q+'ack',{opId:change.opId},b)).data.error,'offline');
 await second.call(q+'heartbeat',{},b);await second.call(q2+'heartbeat',{},b);
 assert.equal((await second.call(q+'ops',op(72,'stock_add',3,1),b)).data.error,'pending_operation');
 assert.equal((await second.call(q2+'ack',{opId:change.opId},b)).status,404);
 const settled=(await second.call(q+'ack',{opId:change.opId},b)).data;
 assert.deepEqual([settled.status,settled.applied.rev,settled.applied.stock],['confirmed',2,3]);
 assert.deepEqual((await second.call('/api/fleet',undefined,b)).data.machines.map(m=>[m.stock,m.uncertain]),[[2,false],[6,false]]);
 assert.equal((await second.call(q+'ops',change,b)).data.status,'confirmed');
 assert.equal(second.f.fleet.state.mock['DEMO-01'].stock,2);
});

test('grow to 4, 6 and 24 with per-device isolation, available list and restart',async t=>{
 let n=1800000000000;
 const opts={now:()=>n,dataFile:join(mkdtempSync(join(tmpdir(),'fleet-v03-')),'state.json')};
 const x=await start(t,opts), a=await x.login(adminPass), viewer=await x.login(viewerPass);
 const fleet=async(cookie=a)=> (await x.call('/api/fleet',undefined,cookie)).data;
 assert.equal((await fleet()).enrollment.availableDevices.length,24);
 assert.equal((await fleet(viewer)).enrollment,undefined);
 const codes=[];
 for(let i=1;i<=24;i++){
  const code='LAB-ETV-'+String(i).padStart(2,'0');
  const qr=await x.call('/api/enrollment',{store:i%2?'駅前':'港モール',name:'機体'+i},a);
  assert.equal(qr.status,201);codes.push(qr.data.code);
  const proof=i%2?{token:new URLSearchParams(new URL(qr.data.link).hash.slice(1)).get('t')}:{manual:qr.data.code};
  const reg=await x.call('/api/enrollment/claim',{...proof,deviceCode:code},a);
  assert.equal(reg.status,201);assert.equal(reg.data.id,'DEMO-'+String(i).padStart(2,'0'));
  if([4,6,24].includes(i)){
   const state=await fleet();assert.equal(state.machines.length,i);assert.equal(state.enrollment.availableDevices.length,24-i);
   assert.equal(new Set(state.machines.map(m=>m.device)).size,i);
   assert.equal(state.machines.filter(m=>m.store==='駅前').length,i/2);
  }
 }
 const before=await fleet();assert.ok(before.machines.every(m=>m.view==='waiting'&&m.stock===null));
 const m5='/api/fleet/DEMO-05/',m6='/api/fleet/DEMO-06/';
 assert.equal((await x.call(m5+'heartbeat',{},a)).status,200);
 assert.equal((await x.call(m6+'heartbeat',{},a)).status,200);
 const request=op(600,'stock_set',1,0);
 assert.equal((await x.call(m6+'ops',request,a)).status,202);
 assert.equal((await x.call(m5+'ack',{opId:request.opId},a)).status,404);
 assert.equal((await x.call(m6+'ack',{opId:request.opId},a)).data.status,'confirmed');
 assert.equal((await fleet()).machines[5].stock,0);
 assert.equal((await fleet()).machines[4].stock,7);
 assert.equal((await x.call('/api/enrollment/claim',{manual:codes[0],deviceCode:'LAB-ETV-99'},a)).data.error,'unknown_demo_device');
 assert.equal((await x.call('/api/enrollment/claim',{manual:codes[0],deviceCode:'LAB-ETV-05'},a)).data.error,'device_already_registered');
 const y=await start(t,opts), a2=await y.login(adminPass);
 const state=(await y.call('/api/fleet',undefined,a2)).data;
 assert.equal(state.machines.length,24); assert.deepEqual(state.enrollment.availableDevices,[]);
 assert.equal(state.machines[5].lastStock,0);assert.notEqual(state.machines[5].view,'online');
});
