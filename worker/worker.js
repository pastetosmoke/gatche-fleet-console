import { DurableObject } from 'cloudflare:workers';
import consoleHTML from './console-html.js';
const enc=new TextEncoder(), STATE='pilot-v1';
const MAX_SNAP=2_000_000, MAX_BODY=2_700_000;
const COOKIE='__Host-gacha_pilot';
const tokenRE=/^[A-Za-z0-9_-]{32,96}$/;
const cmdRE=/^[0-9a-f-]{36}$/;
const b64bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hex=b=>[...new Uint8Array(b)].map(c=>c.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const policy="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
function headers(type,extra={}){return {'Content-Type':type,'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':policy,...extra}}
function json(code,obj){return new Response(JSON.stringify(obj),{status:code,headers:headers('application/json; charset=utf-8')})}
function error(code,e){return json(code,{ok:false,error:e})}
function html(text,code=200){return new Response(text,{status:code,headers:headers('text/html; charset=utf-8')})}
const bad='<!doctype html><meta charset=utf-8><title>ガチャ管理</title><p>共有PWを確認してください。</p>';
const loginForm='<!doctype html><html lang=ja><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>ガチャ管理</title><style>body{font:18px system-ui;max-width:28em;margin:10vh auto;padding:18px}input,button{font:inherit;margin-top:10px;padding:9px}</style><h1>ガチャ管理</h1><form action="/login" method="post"><label>共有PW <input type="password" name="password" autocomplete="current-password" required maxlength="96"></label><br><button>開く</button></form></html>';
function ct(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
async function tag(secret,data){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(data)))}
async function session(req,env){
 const c=(req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(COOKIE+'='));
 const s=c?.slice(COOKIE.length+1)||'',m=/^(\d{10})\.([0-9a-f]{64})$/.exec(s);
 if(!m)return false;
 const n=Math.floor(Date.now()/1000);
 return +m[1]>=n && +m[1]<=n+3600 && ct(m[2],await tag(env.VIEW_SECRET,'gacha-session-v1.'+new URL(req.url).host+'.'+m[1]));
}
function redirect(path,s=''){return new Response(null,{status:303,headers:headers('text/plain',{Location:path,...(s?{'Set-Cookie':s}:{})})})}
async function body(req,max){
 const rd=req.body?.getReader();if(!rd)throw Error();
 let n=0, blocks=[];
 while(true){const d=await rd.read();if(d.done)break;n+=d.value.length;if(n>max){await rd.cancel();throw Error()}blocks.push(d.value)}
 const all=new Uint8Array(n);let i=0;for(const b of blocks){all.set(b,i);i+=b.length}
 return new TextDecoder('utf-8',{fatal:true}).decode(all);
}
function httpJSON(r){return (r.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json'}
function cleanCommand(kind,b){
 if(!b||typeof b!=='object')return null;
 if(kind==='press'&&Object.keys(b).length===2&&['ok','minus','plus','back'].includes(b.key)&&Number.isInteger(b.ms)&&b.ms>=20&&b.ms<=3000)return{kind,key:b.key,ms:b.ms};
 if(kind==='key'&&Object.keys(b).length===1&&['1','2','3','4'].includes(b.key))return{kind,key:b.key};
 return null;
}
function subset(o,keys){const v={};for(const k of keys)if(['string','number','boolean'].includes(typeof o?.[k])&&String(o[k]).length<=60)v[k]=o[k];return v}
function snapshot(s){
 if(!s||typeof s!=='object')return null;
 const out={link:s.connected===true?'接続中':'未接続',status:null,statusAgeMs:-1};
 if(s.connected!==true||!s.status||!Number.isInteger(s.age)||s.age<0||s.age>=5000)return out;
 const d=s.status;out.status=subset(d,['fw','ram','display','valid','sale','gate','boot','mono','keys','capture','stock','counted','ready','paused','pending','audit','reconcile','storage','sold','credit','keysSent','hidAuto','doneMs','menu','uptime']);
 if(!/^[0-9A-Z? _-]{4}$/.test(out.status.ram||'')){out.status.ram='????';out.status.valid=0}
 if(!/^[HL?]{4}$/.test(out.status.keys||''))out.status.keys='????';
 if(typeof d.led_diag==='object')out.status.led_diag=subset(d.led_diag,['rev','gaps','last_reason','last_full','last_full_ms']);
 out.statusAgeMs=s.age;return out;
}
function append(s,x){s.events=[{...x,phone:Date.now()},...(s.events||[])].slice(0,24)}
function dataURL(bytes){return new Response(bytes,{headers:headers('image/png')})}
function png(s){
 if(typeof s!=='string'||s.length>Math.ceil(MAX_SNAP/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))return null;
 const b=b64bytes(s);
 if(b.length<45||b.length>MAX_SNAP||[137,80,78,71,13,10,26,10].some((v,i)=>b[i]!==v))return null;
 const v=new DataView(b.buffer);
 const w=v.getUint32(16),h=v.getUint32(20);
 if(!((w===1024&&h===1280)||(w===1280&&h===1024))||v.getUint32(b.length-8)!==0x49454e44)return null;
 return b;
}
function rawSig(signature){
 const a=b64bytes(signature);if(a.length<8||a.length>72||a[0]!==48||a[1]!==a.length-2)return null;
 let p=2;const out=new Uint8Array(64);
 for(let i=0;i<2;i++){if(a[p++]!==2)return null;let n=a[p++];if(!n||n>33||p+n>a.length||(a[p]&128))return null;
 if(n>1&&a[p]===0){if(!(a[p+1]&128))return null;p++;n--}
 if(n>32)return null;out.set(a.subarray(p,p+n),32*i+32-n);p+=n}
 return p===a.length?out:null;
}
async function verify(req,pub,raw,n){
 try{
 const ts=req.headers.get('X-Fleet-Time')||'',nonce=req.headers.get('X-Fleet-Nonce')||'',sig=req.headers.get('X-Fleet-Signature')||'';
 if(!/^\d{13}$/.test(ts)||Math.abs(n-Number(ts))>120000||!/^[0-9a-f]{32}$/.test(nonce)||!/^[A-Za-z0-9+/=]{8,110}$/.test(sig)||!/^[A-Za-z0-9+/=]{80,132}$/.test(pub))return null;
 const signed=rawSig(sig);if(!signed)return null;
 const u=new URL(req.url),key=await crypto.subtle.importKey('spki',b64bytes(pub),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const msg=['fleet-pilot-v1',u.host,u.pathname,ts,nonce,await sha(raw)].join('\n');
 return await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signed,enc.encode(msg))?nonce:null;
 }catch{return null}
}
async function hasSecrets(env){return tokenRE.test(env.VIEW_SECRET||'')&&tokenRE.test(env.REG_CODE||'')&&!ct(env.VIEW_SECRET,env.REG_CODE)}
export default {async fetch(req,env){
 if(!await hasSecrets(env))return error(503,'setup_required');
 const expires=Date.parse(env.PILOT_EXPIRES||'');
 if(!Number.isFinite(expires)||Date.now()>=expires)return error(410,'test_window_closed');
 const u=new URL(req.url),p=u.pathname,g=req.method;
 if(u.protocol!=='https:'||u.username||u.password)return error(400,'https_only');
 const v=()=>session(req,env), origin=()=>req.headers.get('Origin')===u.origin;
 if(p==='/login'&&g==='GET')return html(loginForm);
 if(p==='/login'&&g==='POST'){
  if(!origin())return error(403,'origin_required');
  try{const pw=new URLSearchParams(await body(req,512)).get('password')||'';
  if(!tokenRE.test(pw)||!ct(pw,env.VIEW_SECRET))return html(bad,401);
  const exp=Math.floor(Date.now()/1000)+3600;
  return redirect('/console',COOKIE+'='+exp+'.'+await tag(env.VIEW_SECRET,'gacha-session-v1.'+u.host+'.'+exp)+'; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Strict');
  }catch{return error(400,'invalid_form')}
 }
 if(p==='/logout'&&g==='GET')return redirect('/login',COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
 if((p==='/'||p==='/console')&&g==='GET')return await v()?html(consoleHTML):redirect('/login');
 if(g==='POST'&&['/device/v1/claim','/device/v1/messages'].includes(p)&&!u.search&&httpJSON(req)){
  if(p.endsWith('/claim')&&!ct(req.headers.get('X-Fleet-Registration')||'',env.REG_CODE))return error(401,'device_login_required');
  return env.PILOT.getByName('test-cabinet-1').fetch(req);
 }
 const readers=['/api/v1/status','/api/v1/display','/api/v1/events','/api/v1/screen.png'];
 const controls=['/api/v1/press','/api/v1/key'];
 if(g==='GET'&&readers.includes(p)||g==='POST'&&controls.includes(p)){
  if(!await v())return error(401,'login_required');
  if(g==='POST'&&(!origin()||u.search||!httpJSON(req)))return error(403,'origin_required');
  if(p.endsWith('/screen.png')&&(u.search||!['same-origin','none'].includes(req.headers.get('Sec-Fetch-Site')||'none')))return error(403,'same_origin_only');
  return env.PILOT.getByName('test-cabinet-1').fetch(req);
 }
 return error(404,'not_available');
}};
export class PilotCabinet extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.waiters=new Map()}
 async tx(fn){return this.ctx.storage.transaction(async t=>{
  const s=await t.get(STATE)||{}; const res=await fn(s);
  if(res.write)await t.put(STATE,s);
  return res;
 })}
 async fetch(req){
  const p=new URL(req.url).pathname, n=Date.now();
  if(p==='/device/v1/claim'||p==='/device/v1/messages'){
   let raw,b;try{raw=await body(req,p.endsWith('/claim')?3000:MAX_BODY);b=JSON.parse(raw)}catch{return error(400,'invalid_payload')}
   if(!b||typeof b!=='object')return error(400,'invalid_payload');
   if(p.endsWith('/claim')){
    if(!await verify(req,b.pub,raw,n))return error(401,'bad_device_proof');
    const r=await this.tx(s=>{
     if(s.pub&&s.pub!==b.pub)return {code:409};
     s.pub=b.pub;return {code:200,write:true};
    });
    return json(r.code,{ok:r.code===200});
   }
   const old=await this.ctx.storage.get(STATE);
   const nonce=await verify(req,old?.pub,raw,n);
   if(!nonce)return error(401,'bad_device_proof');
   const shot=b.result?.result==='screen_captured'?png(b.result.png||''):null;
   const r=await this.tx(s=>{
    if(s.pub!==old.pub)return{code:401};
    s.seen=(s.seen||[]).filter(x=>n-x[1]<=120000);
    if(s.seen.some(x=>x[0]===nonce)||s.seen.length>=100)return{code:409};
    s.seen.push([nonce,n]);s.received=n;s.snapshot=snapshot(b.state);
    let screenId=null;
    if(s.active&&b.result?.id===s.active.id&&['usb_sent','usb_failed','expired','screen_captured','screen_failed'].includes(b.result.result)){
     const a=s.active;
     const result=a.kind==='screen'?(shot?'screen_captured':'screen_failed'):b.result.result;
     if(a.kind==='screen')screenId=a.id;
     append(s,{t:'res',cmd:a.kind==='screen'?'スクショ':a.kind==='press'?'WEB100 '+a.key:'ETV '+a.key,
              r:({usb_sent:'USBへ送信（実機結果は未確認）',usb_failed:'ESP未接続または送信失敗',expired:'期限切れ',screen_failed:'撮影失敗',screen_captured:'撮影完了'})[result]||'不明'});
     s.active=null;
    }
    if(s.active&&n-s.active.sentAt>20000){append(s,{t:'res',cmd:s.active.kind,r:'結果不明。自動再送なし'});s.active=null}
    let cmd=null;
    if(s.pending&&s.pending.expiresAt<=n){append(s,{t:'res',cmd:s.pending.kind,r:'期限切れ。実行なし'});s.pending=null}
    if(!s.active&&s.pending){cmd=s.pending;s.pending=null;s.active={...cmd,sentAt:n}}
    return {code:200,write:true,cmd,screenId};
   });
   if(r.screenId)this.waiters.get(r.screenId)?.(shot);
   return json(r.code,{ok:r.code===200,serverTime:n,command:r.cmd||null});
  }
  if(p.endsWith('/status')||p.endsWith('/display')||p.endsWith('/events')){
   const s=await this.ctx.storage.get(STATE)||{};
   if(p.endsWith('/events'))return json(200,{events:s.events||[]});
   const age=n-(s.received||0),st=s.snapshot?.status;
   if(age>15000||!st)return json(200,{status:null,statusAgeMs:-1,link:age>15000?'オフライン':'ESP未接続'});
   if(p.endsWith('/display'))return json(200,{ram:st.ram,valid:st.valid,display:st.display,ageMs:age+s.snapshot.statusAgeMs});
   return json(200,{status:st,statusAgeMs:age+s.snapshot.statusAgeMs,link:s.snapshot.link});
  }
  const screen=p==='/api/v1/screen.png';let cmd;
  if(screen)cmd={kind:'screen'};
  else try{cmd=cleanCommand(p.endsWith('/press')?'press':'key',JSON.parse(await body(req,512)))}catch{return error(400,'invalid_payload')}
  if(!cmd)return error(400,'invalid_command');
  const id=crypto.randomUUID();
  let resolve;const wait=screen?new Promise(r=>{resolve=r}):null;
  if(screen)this.waiters.set(id,resolve);
  let timer;
  try{
   const r=await this.tx(s=>{
    if(!s.pub||n-(s.received||0)>15000)return{code:409,reason:'cabinet_offline'};
    if((s.pending&&s.pending.expiresAt>n)||(s.active&&n-s.active.sentAt<=20000))return{code:429,reason:'previous_command_pending'};
    s.pending={id,...cmd,expiresAt:n+(screen?9000:7000)};
    append(s,{t:'cmd',cmd:screen?'筐体画面を撮る':(cmd.kind==='press'?'WEB100 ':'ETV ')+cmd.key,from:'Cloudflare'});
    return{code:202,write:true};
   });
   if(r.code!==202)return error(r.code,r.reason);
   if(!screen)return json(202,{ok:true,id,note:'Androidへの配送待ち。結果は履歴で確認'});
   const bytes=await Promise.race([wait,new Promise(r=>{timer=setTimeout(()=>r(null),14500)})]);
   return bytes?dataURL(bytes):error(504,'screen_result_unavailable');
  }finally{if(timer)clearTimeout(timer);if(screen)this.waiters.delete(id)}
 }
}
