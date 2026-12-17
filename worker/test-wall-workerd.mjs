import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign,createHash,randomBytes } from 'node:crypto';
import { Miniflare } from 'miniflare';
const [bundle, clipPath]=process.argv.slice(2);
assert.ok(bundle && clipPath, 'Provide absolute packed Worker and test MP4 paths');
const origin='https://fixture.pasteto.workers.dev', ap='/api/v2/signage', secret='local-test-0123456789012345678901234567890-test';
const hash=b=>createHash('sha256').update(b).digest('hex');
const caps=Array.from({length:6},(_,i)=>({id:'M-0'+(i+2),store:'fixture',name:'Fixture '+(i+2),enrollmentHash:hash('static-'+i),enrollmentUntil:new Date(Date.now()+60000).toISOString()}));
const mf=new Miniflare({workers:[{name:"fleet-fixture",scriptPath:bundle,modules:true,compatibilityDate:'2026-08-06',durableObjects:{PILOT:{className:'PilotCabinet',useSQLite:true}},r2Buckets:{WALL_MEDIA:'fixture-media'},bindings:{VIEW_SECRET:secret,REG_CODE:secret+'-device',PILOT_EXPIRES:new Date(Date.now()+3600000).toISOString(),FLEET_CABINETS:JSON.stringify(caps)}}]});
const req=(p,o={})=>mf.dispatchFetch(origin+p,{redirect:"manual",...o});
try{
 const login=await req('/login',{method:'POST',headers:{Origin:origin},body:'password='+secret});
 assert.equal(login.status,303);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const post=(p,o)=>req(p,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(o)});
 const clip=readFileSync(clipPath);
 const sha=hash(clip);
 const up=await req(ap+'/upload',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'video/mp4','X-Wall-SHA256':sha,'Content-Length':String(clip.length)},body:clip});
 assert.equal(up.status,201,await up.text());
 const epoch=Date.now()+60000;
 const plan=await post(ap,{sha256:sha,epochMs:epoch,durationMs:3000,expectedRevision:0,members:caps.map((c,i)=>({id:c.id,cols:2,rows:3,col:i%2,row:Math.floor(i/2)}))});
 assert.equal(plan.status,201,await plan.text());
 const sample=await post(ap+'/effects',{kind:'paymentApproved',sha256:sha,durationMs:3000,members:[caps[0].id],expectedRevision:0});
 assert.equal(sample.status,201,await sample.text());
 const getSigned=(p,k,data,reg)=>{
  const tm=String(Date.now()),n=randomBytes(16).toString('hex'),encoded=data===null?'':JSON.stringify(data);
  const str=['fleet-pilot-v1',new URL(origin).host,p,tm,n,hash(encoded)].join('\n');
  return req(p,{method:data===null?'GET':'POST',headers:{'Content-Type':'application/json','X-Fleet-Time':tm,'X-Fleet-Nonce':n,'X-Fleet-Signature':sign('sha256',Buffer.from(str),k).toString('base64'),...(reg?{'X-Fleet-Registration':reg}:{})},...(data===null?{}:{body:encoded})});
 };
 for(const [i,c] of caps.entries()){
  const code=await post(ap+'/provision',{cabinet:c.id});
  assert.equal(code.status,201);
  const q=await code.json();assert.equal(new URL(q.qr).searchParams.get('cabinet'),c.id);
  const k=generateKeyPairSync('ec',{namedCurve:'P-256'});
  const path='/device/v2/'+c.id;
  assert.equal((await getSigned(path+'/claim',k.privateKey,{pub:k.publicKey.export({format:'der',type:'spki'}).toString('base64')},q.code)).status,200);
  const reply=await getSigned(path+'/messages',k.privateKey,{state:{connected:true,age:0,status:{ram:'0001'}}});
  assert.equal(reply.status,200);
  const msg=await reply.json();assert.equal(msg.signage.epochMs,epoch);
  assert.deepEqual([msg.signage.col,msg.signage.row,msg.command],[i%2,Math.floor(i/2),null]);
  assert.equal(!!msg.effects.paymentApproved,i===0);
  const download=await getSigned(msg.signage.downloadPath,k.privateKey,null);assert.equal(download.status,200);
  assert.equal(hash(Buffer.from(await download.arrayBuffer())),sha);
 }
 console.log('PASS Cloudflare workerd + local SQLite DO/private R2: real MP4, six QR registrations and scoped downloads, one identical epoch, exclusive transaction effect');
} finally { await mf.dispose(); }
