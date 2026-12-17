import { DurableObject } from 'cloudflare:workers';
import consoleHTML from './console-html.js';
import fleetHTML from './fleet-readonly-html.js';
const enc=new TextEncoder(), STATE='pilot-v1';
const MAX_SNAP=2_000_000, MAX_BODY=2_700_000;
const COOKIE='__Host-gacha_pilot';
const tokenRE=/^[A-Za-z0-9_-]{32,96}$/;
const HID_MAX_AGE=5000;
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
const relayKinds=['stock','pause','done'];
const relayRoutes=Object.fromEntries(['key','press','hidauto',...relayKinds].map(k=>['/api/v1/'+k,k]));
function typedRelay(kind,b){
 if(!b||typeof b!=='object'||Array.isArray(b))return null;
 const n=Object.keys(b).length;
 const quantity=x=>Number.isInteger(x)&&x>=0&&x<=9999;
 if(kind==='stock'&&n===2&&quantity(b.expectedStock)){
  if(quantity(b.set))return {kind,set:b.set,expectedStock:b.expectedStock};
  if(Number.isInteger(b.add)&&b.add>=1&&b.add<=9999&&quantity(b.expectedStock+b.add))return {kind,add:b.add,expectedStock:b.expectedStock};
 }
 if(kind==='pause'&&n===1&&typeof b.paused==='boolean')return {kind,paused:b.paused};
 if(kind==='done'&&n===1&&Number.isInteger(b.seconds)&&b.seconds>=5&&b.seconds<=600)return {kind,seconds:b.seconds};
 return null;
}
function relayReady(s,c,n){
 if(!relayKinds.includes(c.kind))return null;
 const f=s.snapshot,d=f?.status;
 if(!f?.capabilities?.[c.kind]||!d||!Number.isSafeInteger(s.received)||n<s.received||n-s.received+f.statusAgeMs>=5000)return 'unsupported_or_stale';
 if(d.sale!=='idle'||d.credit!==0||d.pending!==false||d.menu!==false)return 'not_idle';
 if(c.kind==='stock'){
  if(d.paused!==true||d.gate!==false)return 'pause_required';
  if(d.stock!==c.expectedStock)return 'stale_stock';
  if(d.storage!==true||('add' in c&&(d.counted!==true||d.audit!==false||d.reconcile!==false)))return 'stock_unsafe';
 }
 return null;
}
function cleanCommand(kind,b){
 if(!b||typeof b!=='object')return null;
 if(kind==='press'&&Object.keys(b).length===2&&['ok','minus','plus','back'].includes(b.key)&&Number.isInteger(b.ms)&&b.ms>=20&&b.ms<=3000)return{kind,key:b.key,ms:b.ms};
 if(kind==='hidauto'&&Object.keys(b).length===1&&typeof b.enabled==='boolean')return{kind,enabled:b.enabled};
 if(kind==='key'&&Object.keys(b).length===1&&['1','2','3','4'].includes(b.key))return{kind,key:b.key};
 return typedRelay(kind,b);
}
function subset(o,keys){const v={};for(const k of keys)if(['string','number','boolean'].includes(typeof o?.[k])&&String(o[k]).length<=60)v[k]=o[k];return v}
function cleanDeviceEvents(list){
 if(!Array.isArray(list))return [];
 const allowed=new Set(['coin','coin_rejected','coin_while_closed','coin_while_paused','display_normal','drop_error','sale','sale_error','sale_started','countdown_end','dispensed','dispense_failed','stock_set','key_sent','esp_hello','stock_low','gate_closed','gate_open','PRESS','KEY','HIDAUTO','ADD','RECONCILE','PAUSE','DONE','STATUS','COUNT','OK','ERR','FAILED','LOCKED']);
 const out=[];
 for(const x of list.slice(0,50)){
  if(!x||typeof x!=='object'||!['ev','res'].includes(x.t))continue;
  const label=x.t==='ev'?x.ev:x.cmd;
  if(!allowed.has(label))continue;
  const data={t:x.t};
  for(const k of ['phone','boot','seq','mono','ms','stock','sold']){
   if(Number.isSafeInteger(x[k])&&x[k]>=0)data[k]=x[k];
  }
  for(const k of ['ev','cmd','r'])if(allowed.has(x[k]))data[k]=x[k];
  if(x.t==='ev'&&x.ev==='stock_set'&&['RECONCILE','ADD','COUNT'].includes(x.detail))data.detail=x.detail;
  out.push(data);
 }
 return out;
}
function snapshot(s){
 if(!s||typeof s!=='object')return null;
 const capabilities=Object.fromEntries([...relayKinds,'events','configRead'].map(k=>[k,s.capabilities?.[k]===true]));
 const out={link:s.connected===true?'接続中':'未接続',status:null,statusAgeMs:-1,hidAutoCapability:false,capabilities,deviceEvents:capabilities.events?cleanDeviceEvents(s.deviceEvents):[]};
 if(s.connected!==true||!s.status||!Number.isInteger(s.age)||s.age<0||s.age>=5000)return out;
 const d=s.status;out.status=subset(d,['fw','ram','display','valid','sale','gate','boot','mono','keys','capture','stock','counted','ready','paused','pending','audit','reconcile','storage','sold','credit','keysSent','hidAuto','doneMs','menu','uptime']);
 if(!/^[0-9A-Z? _-]{4}$/.test(out.status.ram||'')){out.status.ram='????';out.status.valid=0}
 if(!/^[HL?]{4}$/.test(out.status.keys||''))out.status.keys='????';
 if(typeof d.led_diag==='object')out.status.led_diag=subset(d.led_diag,['rev','gaps','last_reason','last_full','last_full_ms']);
 out.statusAgeMs=s.age;
 out.hidAutoCapability=s.capabilities?.hidAuto===true;
 return out;
}
function hidAutoReady(s,n){
 const snapshot=s.snapshot,st=snapshot?.status;
 if(!snapshot?.hidAutoCapability||!st||n<s.received||n-s.received+snapshot.statusAgeMs>=HID_MAX_AGE||typeof st.hidAuto!=='boolean')return 'hidauto_unavailable';
 if(st.sale!=='idle'||st.pending!==false||st.credit!==0||st.menu!==false||st.valid!==15||!/^\d{4}$/.test(st.ram))return 'hidauto_not_idle';
 return null;
}
function commandName(a){
 if(a.kind==='stock')return '管理在庫 '+('set' in a?'設定 '+a.set:'補充 +'+a.add);
 if(a.kind==='pause')return a.paused?'新規受付を一時停止':'新規受付を再開';
 if(a.kind==='done')return 'DONE '+a.seconds+'秒';
 if(a.kind==='hidauto')return '自動送信 '+(a.enabled?'オン':'オフ');
 return a.kind==='screen'?'筐体画面を撮る':(a.kind==='press'?'WEB100 ':'ETV ')+a.key;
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

const fleetPages = Object.freeze({home:'ホーム',inventory:'在庫・補充',sales:'売上',reconciliation:'照合',devices:'機体',media:'配信素材',upload:'アップロード'});
const fleetViewPath='/console-view/';
const fleetShellPath='/console/';
const fleetHome=fleetShellPath+'home';
const laneProfilePath='/api/v1/lane-profile';
// Operator display metadata only. Deliberately separate from the cabinet command queue.
const laneProfileKey='pilot-ui-lane-M01-1-v1';
const emptyLaneProfile=()=>({productName:null,capacity:null,revision:0});
function cleanLaneProfile(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==3||
  !Object.hasOwn(v,'productName')||!Object.hasOwn(v,'capacity')||
  !Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||v.expectedRevision>=Number.MAX_SAFE_INTEGER)return null;
 let productName=v.productName;
 if(productName!==null){
  if(typeof productName!=='string'||productName.length>96||/[\x00-\x1f\x7f-\x9f]/u.test(productName))return null;
  productName=productName.trim();
  if(Array.from(productName).length>48)return null;
  if(!productName)productName=null;
 }
 if(v.capacity!==null&&(!Number.isSafeInteger(v.capacity)||v.capacity<1||v.capacity>9999))return null;
 return {productName,capacity:v.capacity,expectedRevision:v.expectedRevision};
}
function fleetPage(url,prefix){
 if(!url.pathname.startsWith(prefix))return null;
 const page=url.pathname.slice(prefix.length);
 if(!Object.hasOwn(fleetPages,page))return null;
 const mobile=url.search==='?view=mobile';
 if(url.search&&(!mobile||page==='upload'))return null;
 return {page,mobile};
}
const fleetShellPolicy="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src blob:; connect-src 'self'; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const fleetViewPolicy="default-src 'none'; style-src 'unsafe-inline' blob:; script-src 'unsafe-inline' 'unsafe-eval' blob:; img-src data: blob:; font-src data: blob:; media-src data: blob:; frame-src about: blob:; connect-src blob:; form-action 'none'; frame-ancestors 'self'; base-uri 'none'; sandbox allow-scripts";
function fleetBroker(validateRelay){
 const frame=document.getElementById('fleet-console-view');
 const reads=new Set(['/status','/display','/events?limit=30','/config']);
 const posts=new Set(['/press','/key','/hidauto','/stock','/pause','/done']);
 const inflight=new Set();
 let inflightPost=false;
 const reply=(evt,id,http,data)=>{
   if(frame.contentWindow===evt.source)evt.source.postMessage({fleetTransport:'v1',type:'response',id,http,data},'*');
 };
 window.addEventListener('message',async evt=>{
   if(evt.source!==frame.contentWindow||evt.origin!=='null')return;
   const a=evt.data;
   if(a?.type==='fleet-ui-navigation'){
     const pages=['home','inventory','sales','reconciliation','devices','media','upload'];
     if(pages.includes(a.page)){
       const mobile=window.location.search==='?view=mobile'&&a.page!=='upload';
       window.location.assign('/console/'+a.page+(mobile?'?view=mobile':''));
     }
     return;
   }
   if(!a||typeof a!=='object'||a.fleetTransport!=='v1'||a.type!=='request'||!Number.isSafeInteger(a.id)||a.id<1)return;
   const id=a.id;
   const isPost=a.method==='POST';
   if(!(isPost?posts.has(a.path):a.method==='GET'&&reads.has(a.path))){
     reply(evt,id,404,{ok:false,error:'not_available'});return;
   }
   if(inflight.has(id))return;
   if(inflight.size>=8||isPost&&inflightPost){reply(evt,id,429,{ok:false,error:'previous_command_pending'});return}
   const b=isPost?clean(a.path,a.body):null;
   if(isPost&&!b){reply(evt,id,400,{ok:false,error:'invalid_command'});return}
   inflight.add(id);if(isPost)inflightPost=true;
   try {
     const init={method:isPost?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(17000)};
     if(isPost){init.headers={'Content-Type':'application/json'};init.body=JSON.stringify(b);}
     const r=await fetch('/api/v1'+a.path,init);
     const data=await r.json();
     reply(evt,id,r.status,data);
   } catch {
     reply(evt,id,0,{ok:false,error:isPost?'delivery_unknown':'network_error'});
   } finally {
     inflight.delete(id);if(isPost)inflightPost=false;
   }
 });
 function clean(path,b){
   if(!b||typeof b!=='object')return null;
   if(path==='/press'&&Object.keys(b).length===2&&['ok','minus','plus','back'].includes(b.key)&&Number.isInteger(b.ms)&&b.ms>=20&&b.ms<=3000)return {key:b.key,ms:b.ms};
   if(path==='/hidauto'&&Object.keys(b).length===1&&typeof b.enabled==='boolean')return {enabled:b.enabled};
   if(path==='/key'&&Object.keys(b).length===1&&['1','2','3','4'].includes(b.key))return {key:b.key};
   const c=typeof validateRelay==='function'?validateRelay(path.slice(1),b):null;
   if(!c)return null;
   const {kind,...payload}=c;
   return payload;
 }
}
// The inventory iframe may request only this settings record, not another route.
function fleetLaneProfileBridge(clean){
 const frame=document.getElementById('fleet-console-view');
 let busy=false;
 window.addEventListener('message',async e=>{
  const m=e.data;
  if(e.source!==frame.contentWindow||e.origin!=='null'||m?.type!=='fleet-lane-profile-v1'||
    !Number.isSafeInteger(m.id)||m.id<=0||!['read','save'].includes(m.action))return;
  const reply=(status,data)=>{if(frame.contentWindow===e.source)e.source.postMessage({type:'fleet-lane-profile-result-v1',id:m.id,status,data},'*');};
  if(busy){reply(429,{error:'settings_busy'});return;}
  const write=m.action==='save', value=write?clean(m.value):null;
  if(write&&!value){reply(400,{error:'invalid_profile'});return;}
  busy=true;
  try{
   const opt={method:write?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8500)};
   if(write){opt.headers={'Content-Type':'application/json'};opt.body=JSON.stringify(value);}
   const res=await fetch('/api/v1/lane-profile',opt);
   reply(res.status,await res.json());
  }catch{reply(0,{error:'network_error'});}
  finally{busy=false;}
 });
}
function fleetScreenCapture(){
 // This runs in the authenticated top-level shell, not in the opaque iframe.
 const el=id=>document.getElementById(id);
 const frame=el('fleet-console-view'),dialog=el('fleet-screen-dialog'),notice=el('fleet-screen-status');
 const preview=el('fleet-screen-image'),download=el('fleet-screen-download'),close=el('fleet-screen-close');
 let busy=false,previewURL=null;
 const clear=()=>{
   if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}
   preview.hidden=true;preview.removeAttribute('src');
   download.hidden=true;download.removeAttribute('href');
 };
 const labels={
   cabinet_offline:'筐体に接続できません。',
   previous_command_pending:'別の操作が処理中です。',
   screen_result_unavailable:'ETVから画像を受け取れませんでした。',
   test_window_closed:'試験公開の期限が切れています。',
   login_required:'ログインし直してください。'
 };
 window.addEventListener('message',async evt=>{
   if(evt.source!==frame.contentWindow||evt.origin!=='null'||evt.data?.type!=='fleet-screen-request-v1'||evt.data.device!=='M-01'||busy||dialog.open)return;
   busy=true;
   clear();notice.textContent='ETVのスクショを取得中…';
   dialog.showModal();
   try{
     const r=await fetch('/api/v1/screen.png',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(17000)});
     if(!r.ok){
       const detail=await r.json().catch(()=>null);
       notice.textContent=(Object.hasOwn(labels,detail?.error)?labels[detail.error]:null)||
         (r.status===401?labels.login_required:r.status===410?labels.test_window_closed:r.status===429?labels.previous_command_pending:'画像を取得できませんでした。');
       return;
     }
     if(r.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='image/png'){
       notice.textContent='ETVからPNG画像が返りませんでした。';return;
     }
     const blob=await r.blob();
     const signature=new Uint8Array(await blob.slice(0,8).arrayBuffer());
     if(signature.join(',')!=='137,80,78,71,13,10,26,10'){
       notice.textContent='ETVからPNG画像が返りませんでした。';return;
     }
     if(!dialog.open)return;
     previewURL=URL.createObjectURL(blob);
     preview.src=previewURL;preview.hidden=false;
     download.href=previewURL;download.hidden=false;
     notice.textContent='ETVのスクショを取得しました。';
   }catch{
     notice.textContent='通信が完了しませんでした。自動で再撮影はしません。';
   }finally{busy=false;}
 });
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',clear);
 window.addEventListener('pagehide',clear);
}
function fleetShell({page,mobile}){
 const mode=mobile?'?view=mobile':'';
 const nav=Object.entries(fleetPages).map(([key,label])=>'<a href="'+fleetShellPath+key+(key==='upload'?'':mode)+'"'+(key===page?' aria-current="page"':'')+'>'+label+'</a>').join('');
 const chooser=page==='upload'?'':'<a href="'+fleetShellPath+page+(mobile?'':'?view=mobile')+'">'+(mobile?'PC表示':'スマホ表示')+'</a>';
 const screenControls=page==='devices'?'<div class="screen-tools"><dialog id="fleet-screen-dialog" aria-labelledby="fleet-screen-title"><div class="screen-head"><h2 id="fleet-screen-title">M-01のETV画面</h2><button id="fleet-screen-close" type="button" autofocus>閉じる</button></div><p id="fleet-screen-status" role="status">—</p><img id="fleet-screen-image" alt="撮影したM-01のETV画面" hidden><a id="fleet-screen-download" download="M-01-ETV.png" hidden>PNGを保存</a></dialog></div>':'';
 const screenScript=page==='devices'?'<script>('+fleetScreenCapture.toString()+')();</script>':'';
 const profileScript=page==='inventory'?'<script>('+fleetLaneProfileBridge.toString()+')('+cleanLaneProfile.toString()+');</script>':'';
 const text='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+fleetPages[page]+' | Fleet Console</title><style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column;background:#f5f4ef;color:#1f1e1d;font:14px system-ui}header{display:flex;gap:.65rem;align-items:center;flex-wrap:wrap;padding:.5rem .85rem}header a,nav a{color:inherit;white-space:nowrap}nav{display:flex;gap:.35rem;overflow:auto;padding:0 .6rem .4rem}nav a{padding:.3rem .55rem;border:1px solid #b7b5ab;border-radius:.35rem;text-decoration:none}nav a[aria-current]{background:#242821;color:#fff}iframe{display:block;width:100%;flex:1;min-height:0;border:0}.pill{border:1px solid #87906b;border-radius:1em;padding:.1rem .45rem;font-size:.75rem}.grow{flex:1}.screen-tools button,.screen-tools a{font:inherit;color:inherit;border:1px solid #b7b5ab;border-radius:.35rem;background:#fffefa;padding:.35rem .55rem}.screen-tools button:disabled{opacity:.6}.screen-tools dialog{color:#1f1e1d;border:1px solid #b7b5ab;border-radius:.6rem;padding:.9rem;max-width:min(900px,90vw);max-height:90vh;background:#f5f4ef}.screen-tools dialog::backdrop{background:#191b17a0}.screen-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}.screen-head h2{font-size:1.1rem;margin:0}.screen-tools img:not([hidden]){display:block;max-width:100%;max-height:66vh;object-fit:contain;margin:0 auto .8rem}</style></head><body><header><strong>Fleet Console</strong><span class="pill">管理者 · Cloudflare 試験運用</span><span class="grow"></span>'+chooser+'<a href="/logout">ログアウト</a></header><nav aria-label="Fleet Console">'+nav+'</nav>'+screenControls+'<iframe id="fleet-console-view" title="'+fleetPages[page]+'" sandbox="allow-scripts" src="'+fleetViewPath+page+mode+'"></iframe><script>('+fleetBroker.toString()+')('+typedRelay.toString()+');</script>'+screenScript+profileScript+'</body></html>';
 return new Response(text,{headers:headers('text/html; charset=utf-8',{'Content-Security-Policy':fleetShellPolicy})});
}
async function fleetView(req,env,{page,mobile}){
 const u=new URL('/__fleet_pages/'+page+(mobile?'.mobile':'')+'.html',req.url);
 const sourceAssets=env.ASSETS;
 const asset=await sourceAssets.fetch(new Request(u,{method:'GET'}));
 if(asset.status!==200)return error(503,'console_asset_missing');
 let body=await asset.text();
 if(body.includes('__FLEET_FONT_')){
   const atlas=await sourceAssets.fetch(new Request(new URL('/__fleet_pages/sim-fonts.json',req.url),{method:'GET'}));
   if(!atlas.ok)return error(503,'console_asset_missing');
   const fonts=await atlas.json().catch(()=>null);
   if(!fonts||typeof fonts!=='object')return error(503,'console_asset_missing');
   const data=/^data:font\/woff2;base64,[A-Za-z0-9+/]+=*$/;
   body=body.replace(/__FLEET_FONT_([a-f0-9]{12})__/g,(_,name)=>Object.hasOwn(fonts,name)&&typeof fonts[name]==='string'&&data.test(fonts[name])?fonts[name]:'');
 }
 return new Response(body,{headers:headers('text/html; charset=utf-8',{'Content-Security-Policy':fleetViewPolicy})});
}

async function hasSecrets(env){return tokenRE.test(env.VIEW_SECRET||'')&&tokenRE.test(env.REG_CODE||'')&&!ct(env.VIEW_SECRET,env.REG_CODE)}
const cabinetIdRE=/^M-(?:0[2-9]|[1-9]\d{1,3})$/;
const FLEET_PAGE_SIZE=24,FLEET_TRIAL_LIMIT=256,FLEET_SHARDS=24;

const legacy={id:'M-01',store:'既設',name:'1号機'};
const cabinetName=id=>id===legacy.id?'test-cabinet-1':'fleet-v2:'+id;
function configuredFleet(env){
 try{
  const rows=[];
  for(let i=1;i<=FLEET_SHARDS;i++){
   const raw=env[i===1?'FLEET_CABINETS':'FLEET_CABINETS_'+i];
   if(raw===undefined||raw===null||raw==='')continue;
   const slice=JSON.parse(raw);
   if(!Array.isArray(slice)||rows.length+slice.length>=FLEET_TRIAL_LIMIT)return null;
   rows.push(...slice);
  }
  const found=new Set(), hashes=new Set();
  for(const r of rows){
   if(!r||typeof r.id!=='string'||!cabinetIdRE.test(r.id)||found.has(r.id)||hashes.has(r.enrollmentHash)||!['name','store'].every(k=>typeof r[k]==='string'&&r[k].trim()&&r[k].length<=48&&!/[\u0000-\u001f]/.test(r[k]))||!/^[a-f0-9]{64}$/.test(r.enrollmentHash||'')||typeof r.enrollmentUntil!=='string'||!Number.isFinite(Date.parse(r.enrollmentUntil)))return null;
   found.add(r.id);hashes.add(r.enrollmentHash);
  }
  return rows;
 }catch{return null;}
}
function safeFleetCard(r,state,st=null){
 return {id:r.id,store:r.store,name:r.name,state,stock:st?.counted===true&&Number.isInteger(st.stock)&&st.stock>=0?st.stock:null,ram:st?.valid===15&&st.display==='enabled'&&/^[A-Z0-9 _-]{4}$/.test(st.ram||'')?st.ram:null};
}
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
  return redirect(fleetHome,COOKIE+'='+exp+'.'+await tag(env.VIEW_SECRET,'gacha-session-v1.'+u.host+'.'+exp)+'; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Strict');
  }catch{return error(400,'invalid_form')}
 }
 if(p==='/logout'&&g==='GET')return redirect('/login',COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
 if(g==='GET'&&(p==='/'||p==='/console'||p==='/console/')){
   if(!await v())return redirect('/login');
   return redirect(fleetHome+(u.search==='?view=mobile'?'?view=mobile':''));
 }
 if(g==='GET'&&p.startsWith(fleetShellPath)){
   const route=fleetPage(u,fleetShellPath);
   if(!route)return error(404,'not_available');
   if(!await v())return redirect('/login');
   return env.ASSETS?fleetShell(route):html(consoleHTML);
 }
 if(g==='GET'&&p.startsWith(fleetViewPath)){
   const route=fleetPage(u,fleetViewPath);
   if(!route)return error(404,'not_available');
   if(!await v())return redirect('/login');
   if(!env.ASSETS)return error(404,'not_available');
   return fleetView(req,env,route);
 }
 if(g==='POST'&&['/device/v1/claim','/device/v1/messages'].includes(p)&&!u.search&&httpJSON(req)){
  if(p.endsWith('/claim')&&!ct(req.headers.get('X-Fleet-Registration')||'',env.REG_CODE))return error(401,'device_login_required');
  return env.PILOT.getByName('test-cabinet-1').fetch(req);
 }
 if(p===laneProfilePath&&(g==='GET'||g==='POST')){
  if(!await v())return error(401,'login_required');
  if(u.search)return error(404,'not_available');
  if(g==='POST'&&(!origin()||!httpJSON(req)))return error(403,'origin_required');
  // A separate object instance allows metadata to deploy without resetting
  // the active cabinet's message loop or relying on its code version.
  return env.PILOT.getByName('fleet-display-profile-m01-lane1').fetch(req);
 }
 if((p==='/fleet'||p==='/api/v2/fleet')&&g==='GET'){
  if(!await v())return p==='/fleet'?redirect('/login'):error(401,'login_required');
  const rows=configuredFleet(env);
  if(!rows)return error(503,'fleet_config_invalid');
  if(p==='/fleet')return html(fleetHTML);
  const store=u.searchParams.get('store')||'';
  const rawPage=u.searchParams.get('page')??'1';
  if(store.length>48||/[\u0000-\u001f]/.test(store)||!/^\d{1,5}$/.test(rawPage)||+rawPage<1)return error(400,'invalid_filter');
  const configured=[legacy,...rows].sort((a,b)=>Number(a.id.slice(2))-Number(b.id.slice(2)));
  const stores=[...new Set(configured.map(r=>r.store))].sort((a,b)=>a.localeCompare(b,'ja'));
  const matches=configured.filter(x=>!store||x.store===store);
  const pages=Math.max(1,Math.ceil(matches.length/FLEET_PAGE_SIZE));
  const page=Math.min(+rawPage,pages),start=(page-1)*FLEET_PAGE_SIZE;
  const selected=matches.slice(start,start+FLEET_PAGE_SIZE);
  const fetchCard=async r=>{
   try{
    const reply=await env.PILOT.getByName(cabinetName(r.id)).fetch(new Request(u.origin+'/internal/fleet-card'));
    if(!reply.ok)return safeFleetCard(r,'unavailable');
    const {state,status}=await reply.json();
    return safeFleetCard(r,state,status);
   }catch{return safeFleetCard(r,'unavailable')}
  };
  const machines=[];
  for(let i=0;i<selected.length;i+=6)machines.push(...await Promise.all(selected.slice(i,i+6).map(fetchCard)));
  return json(200,{machines,stores,total:configured.length,matched:matches.length,page,pages});
 }
 const scoped=/^\/device\/v2\/(M-\d{2,4})\/(claim|messages)$/.exec(p);
 if(g==='POST'&&scoped&&!u.search&&httpJSON(req)){
  const row=configuredFleet(env)?.find(x=>x.id===scoped[1]);
  if(!row)return error(404,'not_available');
  const h=new Headers(req.headers);
  // Never forward caller-supplied validation results.
  h.delete('X-Fleet-Enroll-Allowed');
  const code=h.get('X-Fleet-Registration')||'';
  h.delete('X-Fleet-Registration');
  const remaining=Date.parse(row.enrollmentUntil)-Date.now();
  if(scoped[2]==='claim'&&remaining>0&&remaining<=300000&&tokenRE.test(code)&&ct(await sha(code),row.enrollmentHash))h.set('X-Fleet-Enroll-Allowed','1');
  return env.PILOT.getByName(cabinetName(row.id)).fetch(new Request(req,{headers:h}));
 }
 const readers=['/api/v1/status','/api/v1/display','/api/v1/events','/api/v1/config','/api/v1/screen.png'];
 const controls=Object.keys(relayRoutes);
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
  if(p===laneProfilePath){
   if(req.method==='GET')return json(200,{ok:true,profile:await this.ctx.storage.get(laneProfileKey)||emptyLaneProfile()});
   if(req.method!=='POST')return error(405,'method_not_allowed');
   let patch;
   try{patch=cleanLaneProfile(JSON.parse(await body(req,768)));}catch{return error(400,'invalid_profile');}
   if(!patch)return error(400,'invalid_profile');
   return this.ctx.storage.transaction(async tx=>{
    const prev=await tx.get(laneProfileKey)||emptyLaneProfile();
    if(prev.revision!==patch.expectedRevision)return json(409,{ok:false,error:'profile_changed'});
    if(prev.capacity===patch.capacity&&prev.productName===patch.productName)return json(200,{ok:true,profile:prev});
    const profile={productName:patch.productName,capacity:patch.capacity,revision:prev.revision+1};
    await tx.put(laneProfileKey,profile);
    return json(200,{ok:true,profile});
   });
  }
  if(p==='/internal/fleet-card'&&req.method==='GET'){
   const s=await this.ctx.storage.get(STATE);
   if(!s?.pub)return json(200,{state:'waiting'});
   if(!s.received)return json(200,{state:'waiting'});
   const age=n-s.received;
   if(age<0||age>=15000)return json(200,{state:'offline'});
   if(!s.snapshot?.status||age+s.snapshot.statusAgeMs>=5000)return json(200,{state:'stale'});
   return json(200,{state:'online',status:s.snapshot.status});
  }
  const v2=/^\/device\/v2\/M-\d{2,4}\/(?:claim|messages)$/.test(p);
  if(v2||p==='/device/v1/claim'||p==='/device/v1/messages'){
   let raw,b;try{raw=await body(req,p.endsWith('/claim')?3000:MAX_BODY);b=JSON.parse(raw)}catch{return error(400,'invalid_payload')}
   if(!b||typeof b!=='object')return error(400,'invalid_payload');
   if(p.endsWith('/claim')){
    if(!await verify(req,b.pub,raw,n))return error(401,'bad_device_proof');
    const r=await this.tx(s=>{
     if(s.pub&&s.pub!==b.pub)return {code:409};
     if(v2&&s.pub===b.pub)return {code:200}; // same key can confirm after restart
     if(v2&&req.headers.get('X-Fleet-Enroll-Allowed')!=='1')return {code:401};
     s.pub=b.pub;return {code:200,write:true};

    });
    return json(r.code,{ok:r.code===200});
   }
   const old=await this.ctx.storage.get(STATE);
   const nonce=await verify(req,old?.pub,raw,n);
   if(!nonce)return error(401,'bad_device_proof');
   const shot=!v2&&b.result?.result==='screen_captured'?png(b.result.png||''):null;
   const r=await this.tx(s=>{
    if(s.pub!==old.pub)return{code:401};
    s.seen=(s.seen||[]).filter(x=>n-x[1]<=120000);
    if(s.seen.some(x=>x[0]===nonce)||s.seen.length>=100)return{code:409};
    s.seen.push([nonce,n]);s.received=n;
    if(v2){
     const state=b.state;
     s.snapshot=snapshot({connected:state?.connected,age:state?.age,
      status:state?.status&&typeof state.status==='object'
        ?subset(state.status,['fw','stock','counted','display','ram','valid','boot','mono']):null});
    }else s.snapshot=snapshot(b.state);
    // The v2 rollout is read-only. No remote command may be delivered to new cabinets yet.
    if(v2)return {code:200,write:true,cmd:null,screenId:null};
    let screenId=null;
    const allowedResult=s.active?.kind==='screen'?['screen_captured','screen_failed','expired']:
     ['usb_sent','usb_failed','expired',...(s.active?.kind==='hidauto'||relayKinds.includes(s.active?.kind)?['not_idle','stale_stock','invalid_command']:[])];
    if(s.active&&b.result?.id===s.active.id&&allowedResult.includes(b.result.result)){
     const a=s.active;
     const result=a.kind==='screen'?(shot?'screen_captured':'screen_failed'):b.result.result;
     if(a.kind==='screen')screenId=a.id;
     append(s,{t:'res',id:a.id,cmd:commandName(a),result,
              r:({usb_sent:'USBへ送信（実機結果は未確認）',usb_failed:'ESP未接続または送信失敗',expired:'期限切れ',screen_failed:'撮影失敗',screen_captured:'撮影完了',not_idle:'待機条件を満たさないため未送信',stale_stock:'在庫値が変わったため未送信',invalid_command:'無効なコマンドのため未送信'})[result]||'不明'});
     s.active=null;
    }
    if(s.active&&n-s.active.sentAt>20000){append(s,{t:'res',id:s.active.id,cmd:commandName(s.active),r:'結果不明。自動再送なし'});s.active=null}
    let cmd=null;
    if(s.pending&&s.pending.expiresAt<=n){append(s,{t:'res',id:s.pending.id,cmd:commandName(s.pending),r:'期限切れ。実行なし'});s.pending=null}
    if(!s.active&&s.pending){
     const a=s.pending;
     s.pending=null;
     const reason=a.kind==='hidauto'?hidAutoReady(s,n):relayReady(s,a,n);
     if(reason)append(s,{t:'res',id:a.id,cmd:commandName(a),result:reason,r:'状態が変わったため未送信'});
     else{cmd=a;s.active={...cmd,sentAt:n}}
    }
    return {code:200,write:true,cmd,screenId};
   });
   if(r.screenId)this.waiters.get(r.screenId)?.(shot);
   return json(r.code,{ok:r.code===200,serverTime:n,command:r.cmd||null});
  }
  if(['/api/v1/status','/api/v1/display','/api/v1/events','/api/v1/config'].includes(p)){
   const s=await this.ctx.storage.get(STATE)||{};
   const age=n-(s.received||0),st=s.snapshot?.status;
   const capabilities=age>=0&&age<=15000?s.snapshot?.capabilities??{}:{};
   if(p.endsWith('/events'))return json(200,{events:s.events||[],deviceEvents:capabilities.events?s.snapshot.deviceEvents:[],deviceEventsAvailable:capabilities.events===true});
   const totalAge=st&&age>=0?age+s.snapshot.statusAgeMs:-1;
   if(p.endsWith('/config'))return json(200,{config:capabilities.configRead&&totalAge>=0&&totalAge<5000?subset(st,['paused','doneMs','hidAuto']):null});
   if(age>15000||!st)return json(200,{status:null,statusAgeMs:-1,hidAutoCapable:false,hidAutoInstalled:false,relayCapabilities:capabilities,link:age>15000?'オフライン':'ESP未接続'});
   if(p.endsWith('/display'))return json(200,{ram:st.ram,valid:st.valid,display:st.display,ageMs:totalAge});
   return json(200,{status:st,statusAgeMs:totalAge,link:s.snapshot.link,hidAutoInstalled:s.snapshot.hidAutoCapability===true,hidAutoCapable:!hidAutoReady(s,n),relayCapabilities:capabilities});
  }
  const screen=p==='/api/v1/screen.png';let cmd;
  if(screen)cmd={kind:'screen'};
  else {
   if(!Object.hasOwn(relayRoutes,p))return error(404,'not_available');
   try{cmd=cleanCommand(relayRoutes[p],JSON.parse(await body(req,512)))}catch{return error(400,'invalid_payload')}
  }
  if(!cmd)return error(400,'invalid_command');
  const id=crypto.randomUUID();
  let resolve;const wait=screen?new Promise(r=>{resolve=r}):null;
  if(screen)this.waiters.set(id,resolve);
  let timer;
  try{
   const r=await this.tx(s=>{
    if(!s.pub||n-(s.received||0)>15000)return{code:409,reason:'cabinet_offline'};
    if((s.pending&&s.pending.expiresAt>n)||(s.active&&n-s.active.sentAt<=20000))return{code:429,reason:'previous_command_pending'};
    const reason=cmd.kind==='hidauto'?hidAutoReady(s,n):relayReady(s,cmd,n);
    if(reason)return{code:409,reason};
    s.pending={id,...cmd,expiresAt:n+(cmd.kind==='hidauto'||relayKinds.includes(cmd.kind)?5000:screen?9000:7000)};
    append(s,{t:'cmd',id,cmd:commandName(cmd),from:'Cloudflare'});
    return{code:202,write:true};
   });
   if(r.code!==202)return error(r.code,r.reason);
   if(!screen)return json(202,{ok:true,id,note:'Androidへの配送待ち。結果は履歴で確認'});
   const bytes=await Promise.race([wait,new Promise(r=>{timer=setTimeout(()=>r(null),14500)})]);
   return bytes?dataURL(bytes):error(504,'screen_result_unavailable');
  }finally{if(timer)clearTimeout(timer);if(screen)this.waiters.delete(id)}
 }
}
