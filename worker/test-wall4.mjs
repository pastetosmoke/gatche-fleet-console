// Run against `wrangler dev` with test secrets: node test-wall4.mjs http://127.0.0.1:8787
import assert from "node:assert/strict";
import {generateKeyPairSync, sign, createHash, randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
const base = process.argv[2], origin = new URL(base).origin.replace("http:", "https:");
const host = new URL(origin).host;
const call = (path, init = {}) => fetch(base + path, {redirect: "manual", ...init});
const sha = d => createHash("sha256").update(d).digest("hex");
const signed = (key, path, body) => {
  const t = String(Date.now()), n = randomBytes(16).toString("hex");
  const msg = ["fleet-pilot-v1", host, path, t, n, sha(body)].join("\n");
  return {"X-Fleet-Time": t, "X-Fleet-Nonce": n, "X-Fleet-Signature": sign("sha256", Buffer.from(msg), key).toString("base64")};
};
const send = (key, path, payload, extra = {}) => {
  const body = JSON.stringify(payload);
  return call(path, {method: "POST", body, headers: {"Content-Type": "application/json", ...signed(key, path, body), ...extra}});
};
const login = await call("/login", {method: "POST", headers: {Origin: origin}, body: "password=" + "v".repeat(40)});
assert.equal(login.status, 303);
assert.equal(login.headers.get("location"), "/home");
const admin = {Cookie: login.headers.get("set-cookie").split(";")[0], Origin: origin, "Content-Type": "application/json"};
assert.equal((await call("/api/start", {method: "POST", headers: {Origin: origin}})).status, 401);
assert.equal((await call("/api/start", {method: "POST", headers: {...admin, Origin: "https://else.example"}})).status, 403);
assert.equal((await call("/api/v1/key", {method: "POST", headers: admin})).status, 404);
const units = [];
for (const id of ["M-31", "M-32", "M-33", "M-34"]) {
  const issued = await call("/api/v2/signage/provision", {method: "POST", headers: admin, body: JSON.stringify({cabinet: id})});
  assert.equal(issued.status, 201);
  const {code} = await issued.json();
  const {privateKey, publicKey} = generateKeyPairSync("ec", {namedCurve: "P-256"});
  const pub = publicKey.export({format: "der", type: "spki"}).toString("base64");
  const claim = `/device/v2/${id}/claim`;
  assert.equal((await send(privateKey, claim, {pub}, {"X-Fleet-Registration": "x".repeat(48)})).status, 401);
  assert.equal((await send(privateKey, claim, {pub}, {"X-Fleet-Registration": code})).status, 200);
  units.push({id, privateKey});
}
const started = await call("/api/start", {method: "POST", headers: admin});
assert.equal(started.status, 202);
const {epochMs} = await started.json();
const video = readFileSync(new URL("./wall4.mp4", import.meta.url));
for (const [i, u] of units.entries()) {
  const r = await send(u.privateKey, `/device/v2/${u.id}/messages`, {state: {connected: false, age: -1}});
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.command, null);
  assert.deepEqual([data.signage.col, data.signage.row, data.signage.cols, data.signage.rows, data.signage.epochMs], [...[[1, 1], [0, 1], [0, 0], [1, 0]][i], 2, 2, epochMs]);
  assert.equal(data.signage.sha256, sha(video));
  const got = await call(data.signage.downloadPath, {headers: signed(u.privateKey, data.signage.downloadPath, "")});
  assert.equal(got.status, 200);
  assert.equal(sha(Buffer.from(await got.arrayBuffer())), sha(video));
  assert.equal((await call(data.signage.downloadPath)).status, 401);
}
assert.equal((await call("/api/start", {method: "POST", headers: admin})).status, 202);
// upload, publish and revert
assert.equal((await call("/upload")).status, 303);
const page = await call("/upload", {headers: admin});
assert.equal(page.status, 200);
const markup = await page.text();
assert.match(markup, /映像の登録/);
assert.match(markup, /data-dc-script/);
assert.match(markup, /class="pn live-wall-media"/);
assert.match(markup, /data-slot="standby"/);
assert.match(markup, /data-slot="payment"/);
assert.match(markup, /data-slot="dispense"/);
const live = async () => {
  const res = await call("/api/live-media", {headers: admin});
  assert.equal(res.status, 200);
  return (await res.json()).slots;
};
const preview = (slot, hash, headers = admin) => call("/api/live-media/" + slot + "/" + hash, {headers});
const installed = await live();
assert.equal(installed.standby.sha256, sha(video));
assert.equal(installed.standby.builtin, true);
assert.equal(installed.payment, null);
assert.equal(installed.dispense, null);
assert.equal((await call("/api/live-media")).status, 401);
assert.equal((await preview("standby", sha(video), {})).status, 401);
assert.equal((await preview("payment", sha(video))).status, 404);
const builtIn = await preview("standby", sha(video));
assert.equal(builtIn.status, 200);
assert.equal(builtIn.headers.get("cache-control"), "private,no-store");
assert.equal(sha(Buffer.from(await builtIn.arrayBuffer())), sha(video));

for (const name of ["home", "restock", "ledger", "settle", "garage"]) {
  assert.equal((await call("/" + name)).status, 303);
  const screen = await call("/" + name, {headers: admin});
  assert.equal(screen.status, 200);
  for (const [, asset] of (await screen.text()).matchAll(/"(\/assets\/[0-9a-f-]{36})"/g)) assert.equal((await call(asset)).status, 200);
}
// records: counting stock produces cash sales that a collection is checked against
const act = body => call("/api/ops/act", {method: "POST", headers: {...admin, "Content-Type": "application/json"}, body: JSON.stringify(body)});
const ops = async () => (await call("/api/ops", {headers: admin})).json();
assert.equal((await call("/api/ops")).status, 401);
assert.equal((await act({type: "restock", mid: "M-33", qty: 30})).status, 200);
assert.equal((await act({type: "restock", mid: "M-33", qty: 1})).status, 409);
assert.equal((await act({type: "count", mid: "M-33", left: 27})).status, 200);
assert.equal((await act({type: "settle", mid: "M-33", month: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7)})).status, 409);
assert.equal((await act({type: "collect", mid: "M-33", amount: 600})).status, 200);
const state = await ops();
assert.deepEqual([state.machines["M-33"].stock, state.log[0].expected, state.log[0].diff], [27, 900, -300]);
assert.equal((await act({type: "sale", mid: "__proto__", qty: 1, pay: "cash"})).status, 409);
const free = Buffer.alloc(3 * 1024 * 1024); free.writeUInt32BE(free.length, 0); free.write("free", 4);
const custom = Buffer.concat([video, free]);
const put = (body, extra = {}) => call("/api/media", {method: "POST", body,
  headers: {...admin, "Content-Type": "video/mp4", "X-Duration-Ms": "8000", ...extra}});
assert.equal((await put(custom, {Cookie: ""})).status, 401);
assert.equal((await put(custom, {Origin: "https://else.example"})).status, 403);
assert.equal((await put(Buffer.from("not a video at all, sorry"))).status, 400);
assert.equal((await put(custom)).status, 201);
const u = units[0];
const poll = async () => (await (await send(u.privateKey, `/device/v2/${u.id}/messages`, {state: {connected: false, age: -1}})).json()).signage;
const now = await poll();
assert.deepEqual([now.sha256, now.durationMs, now.bytes], [sha(custom), 8000, custom.length]);
const file = await call(now.downloadPath, {headers: signed(u.privateKey, now.downloadPath, "")});
assert.equal(sha(Buffer.from(await file.arrayBuffer())), sha(custom));
assert.equal((await call("/api/media/reset", {method: "POST", headers: admin, body: "{}"})).status, 202);
assert.equal((await poll()).sha256, sha(video));
// heartbeat carries the video the cabinet was told to show
await poll();
await new Promise(r => setTimeout(r, 500));
assert.equal((await (await call("/api/ops", {headers: admin})).json()).seen[u.id].sha256, sha(video));
// payment and dispense clips: registered per step, independent of the wall video
const clip = n => { const pad = Buffer.alloc(n); pad.writeUInt32BE(n, 0); pad.write("free", 4); return Buffer.concat([video, pad]); };
const putClip = (kind, body, extra = {}) => call("/api/effect/" + kind, {method: "POST", body,
  headers: {...admin, "Content-Type": "video/mp4", "X-Duration-Ms": "4000", ...extra}});
assert.equal((await putClip("payment", clip(64), {Cookie: ""})).status, 401);
assert.equal((await putClip("payment", clip(64), {"X-Duration-Ms": "31000"})).status, 400);
assert.equal((await putClip("payment", clip(64), {"X-Video-Name": encodeURIComponent("payment-sample.mp4")})).status, 201);
assert.equal((await putClip("dispense", clip(128))).status, 201);
for (const n of [256, 512]) assert.equal((await put(clip(n))).status, 201); // wall uploads must not drop the clips
const effects = async () => (await (await send(u.privateKey, `/device/v2/${u.id}/messages`, {state: {connected: false, age: -1}})).json()).effects;
const both = await effects();
const during = await live();
assert.equal(during.standby.sha256, sha(clip(512)));
assert.deepEqual(during.payment.members, ["M-31", "M-32", "M-33", "M-34"]);
assert.equal(during.payment.name, "payment-sample.mp4");
for (const [slot, data] of [["standby", clip(512)], ["payment", clip(64)], ["dispense", clip(128)]]) {
  const r = await preview(slot, sha(data));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "video/mp4");
  assert.equal(sha(Buffer.from(await r.arrayBuffer())), sha(data));
}
assert.equal((await preview("standby", sha(clip(256)))).status, 404);

for (const [kind, n] of [["paymentApproved", 64], ["dispensing", 128]]) {
  assert.deepEqual([both[kind].sha256, both[kind].durationMs], [sha(clip(n)), 4000]);
  const got = await call(both[kind].downloadPath, {headers: signed(u.privateKey, both[kind].downloadPath, "")});
  assert.equal(sha(Buffer.from(await got.arrayBuffer())), sha(clip(n)));
}
assert.equal((await call("/api/effect/payment/reset", {method: "POST", headers: admin, body: "{}"})).status, 200);
const left = await effects();
assert.equal((await live()).payment, null);
assert.equal((await preview("payment", sha(clip(64)))).status, 404);
assert.equal((await preview("dispense", sha(clip(128)))).status, 200);

assert.deepEqual([left.paymentApproved, left.dispensing.sha256], [null, sha(clip(128))]);
assert.equal((await putClip("payment", clip(64))).status, 201);
assert.equal((await effects()).paymentApproved.revision, 3);
// Groups are standby-only. Saving a draft never changes an assigned clip.
const groupSpec=[
  {id:"g1",name:"Upper two",members:["M-33","M-34"]},
  {id:"g2",name:"Lower two",members:["M-32","M-31"]},
];
const groupApi=(path,opts={})=>call("/api/groups"+path,opts);
const groupState=async()=>{
  const r=await groupApi("",{headers:admin});assert.equal(r.status,200);return r.json();
};
const saveGroups=(groups,rev,extra={})=>groupApi("",{method:"POST",headers:{...admin,...extra},body:JSON.stringify({expectedRevision:rev,groups})});
const from=async (id)=>{
  const unit=units.find(u=>u.id===id);
  const reply=await send(unit.privateKey,"/device/v2/"+id+"/messages",{state:{connected:false,age:-1}});
  assert.equal(reply.status,200);
  return reply.json();
};
const readAll=async()=>Object.fromEntries(await Promise.all(units.map(async u=>[u.id,(await from(u.id)).signage])));
const allBefore=await readAll(), effectsBefore=(await from("M-31")).effects;
assert.deepEqual((await groupState()).layout,{revision:0,groups:[]});
assert.equal((await groupApi("")).status,401);
assert.equal((await call("/groups")).status,303);
assert.equal((await call("/garage")).status,303);
for(const path of ["/home","/restock","/ledger","/settle","/garage","/upload","/groups"]){
  const page=await (await call(path,{headers:admin})).text();
  assert.match(page,/<nav class="dock" aria-label="画面切替">[\s\S]*?href="\/groups"/);
  if(path==="/groups")assert.match(page,/href="\/groups" aria-current="page"/);
  if(path==="/garage"){
    assert.match(page,/id="garageQr"/);
    assert.doesNotMatch(page,/aria-label="待機映像グループ"/);
  }
}
assert.match(await (await call("/groups",{headers:admin})).text(),/window\.wallKit=/);
assert.equal((await saveGroups(groupSpec,0,{Origin:"https://else.example"})).status,403);
assert.equal((await saveGroups([{id:"g1",name:"Diagonal",members:["M-33","M-31"]}],0)).status,400);
assert.equal((await saveGroups([{...groupSpec[0]},{...groupSpec[1],members:["M-34"]}],0)).status,400);
assert.equal((await saveGroups(groupSpec,0)).status,200);
assert.equal((await saveGroups(groupSpec,0)).status,409);
assert.deepEqual(await readAll(),allBefore);
const groupPut=(id,blob,layout,active=0,extra={})=>groupApi("/"+id+"/media",{method:"POST",body:blob,headers:{
  ...admin, "Content-Type":"video/mp4","X-Group-Revision":String(layout),"X-Group-Active-Revision":String(active),
  "X-Duration-Ms":"6000","X-Video-Name":"group-still.png",...extra,
}});
const up=clip(1024), low=clip(2048);
assert.equal((await groupPut("g1",up,0)).status,409);
assert.equal((await groupPut("g1",up,1,0,{Cookie:""})).status,401);
assert.equal((await groupPut("g1",up,1,0,{Origin:"https://else.example"})).status,403);
assert.equal((await groupPut("g1",up,1)).status,201);
const afterUpper=await readAll();
assert.deepEqual(afterUpper["M-31"],allBefore["M-31"]);
assert.deepEqual(afterUpper["M-32"],allBefore["M-32"]);
for(const [i,id] of ["M-33","M-34"].entries()){
  const p=afterUpper[id];
  assert.deepEqual([p.cols,p.rows,p.col,p.row,p.sha256,p.durationMs],[2,1,i,0,sha(up),6000]);
  assert.equal(p.epochMs,afterUpper["M-33"].epochMs);
  assert.ok(p.revision>allBefore[id].revision);
}
assert.equal((await groupPut("g1",low,1)).status,409);
assert.equal((await groupPut("g2",low,1)).status,201);
const afterBoth=await readAll();
assert.deepEqual(afterBoth["M-33"],afterUpper["M-33"]);
assert.deepEqual(afterBoth["M-34"],afterUpper["M-34"]);
assert.deepEqual([afterBoth["M-32"].sha256,afterBoth["M-32"].col,afterBoth["M-31"].col],[sha(low),0,1]);
assert.deepEqual((await from("M-31")).effects,effectsBefore);
const groupMeta=await groupState();
assert.equal(groupMeta.active.length,2);
assert.equal(groupMeta.active.find(x=>x.id==="g1").nameOnDisk,"group-still.png");
assert.equal((await groupApi("/g2/media/"+sha(up),{headers:admin})).status,404);
const groupFile=await groupApi("/g1/media/"+sha(up),{headers:admin});
assert.equal(sha(Buffer.from(await groupFile.arrayBuffer())),sha(up));
const u33=units.find(x=>x.id==="M-33"), u32=units.find(x=>x.id==="M-32");
const rightPath=afterBoth["M-33"].downloadPath;
const groupSigned=await call(rightPath,{headers:signed(u33.privateKey,rightPath,"")});
assert.equal(sha(Buffer.from(await groupSigned.arrayBuffer())),sha(up));
const wrongPath="/device/v2/M-32/media/"+sha(up);
assert.equal((await call(wrongPath,{headers:signed(u32.privateKey,wrongPath,"")})).status,404);
assert.equal((await put(custom)).status,409);
assert.equal((await saveGroups([groupSpec[1]],1)).status,409);
const groupReset=(id,expectedActiveRevision)=>groupApi("/"+id+"/reset",{method:"POST",headers:admin,body:JSON.stringify({expectedRevision:1,expectedActiveRevision})});
assert.equal((await groupReset("g1",0)).status,409);
assert.equal((await groupReset("g1",afterBoth["M-33"].revision)).status,200);
const afterReset=await readAll();
assert.deepEqual(afterReset["M-32"],afterBoth["M-32"]);
assert.deepEqual(afterReset["M-31"],afterBoth["M-31"]);
for(const id of ["M-33","M-34"]){
  const {revision,...fallback}=afterReset[id], {revision:ignored,...prior}=allBefore[id];
  assert.deepEqual(fallback,prior);
  assert.ok(revision>afterBoth[id].revision);
}
assert.equal((await groupReset("g2",afterBoth["M-32"].revision)).status,200);
const allRestored=await readAll();
assert.equal((await put(custom)).status,201);
assert.ok((await from("M-32")).signage.revision>allRestored["M-32"].revision);
console.log("PASS: saved groups, two independent two-cabinet videos, exact scoped reads, fallback, unchanged effects, monotonic revisions");
console.log("PASS: upload, publish, device download, revert; 4 enrollments, synchronized start, tile assignment, signed video download, auth");

const enrollmentPath="/api/garage/enrollment", pairPath="/api/v2/signage/pair";
assert.equal((await call(enrollmentPath)).status,401);
const garage=await (await call("/garage",{headers:admin})).text();
assert.match(garage,/id="garageQr"/);
assert.match(garage,/\/signage\/qr-reader\.js/);
const getSlot=async()=>await (await call(enrollmentPath,{headers:admin})).json();
const beforeSlot=await getSlot();
const approval=(cabinet,pair,headers=admin)=>call(pairPath,{method:"POST",headers,body:JSON.stringify({cabinet,pair})});
if(!beforeSlot.enabled){
  assert.equal((await approval("M-35","0".repeat(32))).status,404);
}else{
  assert.deepEqual(beforeSlot,{ok:true,enabled:true,cabinet:"M-35",registered:false,pending:false});
  const baseline=await readAll();
  const secret=randomBytes(32).toString("hex"), pair=sha(secret).slice(0,32);
  assert.equal((await call("/signage/qr-reader.js")).status,401);
  assert.equal((await call("/signage/qr-reader.js",{headers:admin})).status,200);
  assert.equal((await approval("M-35",pair,{...admin,Cookie:""})).status,401);
  assert.equal((await approval("M-35",pair,{...admin,Origin:"https://else.example"})).status,403);
  for(const mid of ["M-31","M-32","M-33","M-34","M-36"]) assert.equal((await approval(mid,pair)).status,404);
  const triedLegacy=await call("/api/v2/signage/provision",{method:"POST",headers:admin,body:JSON.stringify({cabinet:"M-35"})});
  assert.equal(triedLegacy.status,404);
  assert.equal((await approval("M-35",pair)).status,202);
  assert.equal((await getSlot()).pending,true);
  assert.equal((await approval("M-35","f".repeat(32))).status,409);
  const check=await call(pairPath+"-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cabinet:"M-35",secret})});
  assert.equal(check.status,200);
  const {privateKey,publicKey}=generateKeyPairSync("ec",{namedCurve:"P-256"});
  const pub=publicKey.export({format:"der",type:"spki"}).toString("base64"), claim="/device/v2/M-35/claim";
  assert.equal((await send(privateKey,claim,{pub},{"X-Fleet-Registration":"b".repeat(64)})).status,401);
  assert.equal((await send(privateKey,claim,{pub},{"X-Fleet-Registration":secret})).status,200);
  assert.equal((await getSlot()).registered,true);
  assert.equal((await getSlot()).pending,false);
  assert.equal((await approval("M-35",pair)).status,409);
  assert.deepEqual(await readAll(),baseline);
  assert.equal((await (await send(privateKey,"/device/v2/M-35/messages",{state:{connected:false,age:-1}})).json()).signage,null);
  console.log("PASS: garage QR approval, one isolated slot, signed claim, unchanged original four");
}

// Arbitrary member selection and explicit tile placement are independent of the physical map.
const mirror={id:'g1',name:'Any three',mode:'mirror',members:['M-33','M-32','M-31']};
const arrange={id:'g1',name:'3 with missing panel',mode:'tiles',members:mirror.members,cols:3,rows:2,tiles:[
  {id:'M-31',col:0,row:0},{id:'M-33',col:2,row:0},{id:'M-32',col:1,row:1}
]};
const layoutRev=(await groupState()).layout.revision;
const flexibleBefore=await readAll();
const unordered=[...arrange.tiles];
const bad=[{...arrange,tiles:[unordered[0],{...unordered[1],col:0},unordered[2]]},{...arrange,cols:1},{...arrange,tiles:unordered.slice(1)},{...arrange,cols:9},{...mirror,tiles:unordered}];
for(const x of bad)assert.equal((await saveGroups([x],layoutRev)).status,400);
const diagonal={...mirror,id:'g2',members:['M-33','M-31']};
assert.equal((await saveGroups([diagonal],layoutRev)).status,200);
assert.deepEqual(await readAll(),flexibleBefore);
assert.equal((await saveGroups([mirror],layoutRev+1)).status,200);
const mirrorBlob=clip(4112), tileBlob=clip(8224);
assert.equal((await groupPut('g1',mirrorBlob,layoutRev+2)).status,201);
const mirrorPlan=await readAll();
for(const mid of mirror.members){
 const p=mirrorPlan[mid];
 assert.deepEqual([p.cols,p.rows,p.col,p.row,p.sha256],[1,1,0,0,sha(mirrorBlob)]);
 assert.equal(p.epochMs,mirrorPlan['M-33'].epochMs);
}
assert.deepEqual(mirrorPlan['M-34'],flexibleBefore['M-34']);
assert.equal((await saveGroups([arrange],layoutRev+2)).status,200);
assert.deepEqual(await readAll(),mirrorPlan);
assert.equal((await groupPut('g1',tileBlob,layoutRev+2,mirrorPlan['M-33'].revision)).status,409);
assert.equal((await groupPut('g1',tileBlob,layoutRev+3,mirrorPlan['M-33'].revision)).status,201);
const tiled=await readAll();
for(const {id,col,row} of arrange.tiles){
 const p=tiled[id];
 assert.deepEqual([p.cols,p.rows,p.col,p.row,p.sha256],[3,2,col,row,sha(tileBlob)]);
 assert.equal(p.epochMs,tiled['M-33'].epochMs);
}
assert.deepEqual(tiled['M-34'],flexibleBefore['M-34']);
assert.deepEqual((await groupState()).active[0].tiles,arrange.tiles);
assert.deepEqual((await from('M-31')).effects,effectsBefore);
console.log("PASS: diagonal membership, three mirrored cabinets, blank tiles and manual positions, save is not republish");

const capacity=(await groupState()).cabinets;
if(capacity.length===12){
 const state12=await groupState();
 const prior=state12.active.find(g=>g.id==='g1');
 const layout0=state12.layout.revision;
 assert.equal((await groupApi('/g1/reset',{method:'POST',headers:admin,body:JSON.stringify({expectedRevision:layout0,expectedActiveRevision:prior.revision})})).status,200);
 const extras=capacity.filter(c=>c.additional);
 assert.deepEqual(extras.map(c=>c.id),Array.from({length:8},(_,i)=>'M-'+(35+i)));
 assert.deepEqual(state12.commonMembers,['M-33','M-34','M-32','M-31']);
 for(const {id} of extras){
  const issued=await call('/api/v2/signage/provision',{method:'POST',headers:admin,body:JSON.stringify({cabinet:id})});
  assert.equal(issued.status,201);
  const {code}=await issued.json(), {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
  const pub=publicKey.export({format:'der',type:'spki'}).toString('base64');
  assert.equal((await send(privateKey,'/device/v2/'+id+'/claim',{pub},{'X-Fleet-Registration':code})).status,200);
  units.push({id,privateKey});
  assert.equal((await from(id)).signage,null);
 }
 const matrix=async(cols,rows,rev,active)=>{
  const m={id:'g12',name:'12 screens',members:capacity.map(c=>c.id),mode:'tiles',cols,rows,
     tiles:capacity.map((c,i)=>({id:c.id,col:i%cols,row:Math.floor(i/cols)}))};
  assert.equal((await saveGroups([m],rev)).status,200);
  const blob=clip(9200+cols);
  assert.equal((await groupPut('g12',blob,rev+1,active)).status,201);
  const all=await readAll();
  for(const {id,col,row} of m.tiles)assert.deepEqual([all[id].cols,all[id].rows,all[id].col,all[id].row,all[id].sha256],[cols,rows,col,row,sha(blob)]);
  assert.equal(new Set(Object.values(all).map(v=>v.epochMs)).size,1);
  const extra=units.at(-1), path=all[extra.id].downloadPath;
  const got=await call(path,{headers:signed(extra.privateKey,path,'')});
  assert.equal(got.status,200);
  assert.equal(sha(Buffer.from(await got.arrayBuffer())),sha(blob));
  return all[m.members[0]].revision;
 };
 const active=await matrix(4,3,layout0,0);
 await matrix(6,2,layout0+1,active);
 assert.deepEqual((await from('M-31')).effects,effectsBefore);
 console.log("PASS: 12 provisioned cabinets, 4x3 and 6x2 layouts, one shared epoch, extra cabinet signed download");
}
