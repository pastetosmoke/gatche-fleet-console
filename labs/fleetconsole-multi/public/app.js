const $=id=>document.getElementById(id);
const paths=location.pathname, appMode=paths==='/inventory'||paths==='/claim';
const params=new URLSearchParams(location.hash.slice(1));let qrToken=params.get('t')||'';
if(location.hash)history.replaceState(null,'',location.pathname);
const strip=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={stock_set:'在庫設定',stock_add:'補充登録',pause:'受付停止',resume:'受付再開',screen:'模擬スクショ',registered:'機体登録',online:'初回受信',offline:'通信停止',pending:'送信待ち',confirmed:'確認済み',unknown:'結果未確認',not_applied:'未適用を確認',mock_dispense:'模擬排出',expired:'期限切れ',rejected:'拒否'};
const errors={login_required:'ログインしてください。',wrong_password:'パスワードが違います。',login_rate:'試行が多すぎます。1分待ってください。',permission:'この操作の権限がありません。',required_fields:'店舗名と機体名を入力してください。',code_unavailable:'登録コードが無効・期限切れ・使用済みです。',unknown_demo_device:'検証用の端末コードを選んでください。',device_already_registered:'この端末は登録済みです。',offline:'新しい機体状態が未受信です。',stale_revision:'在庫または機体状態が変わりました。再確認してください。',pending_operation:'この機体に確認待ちの操作があります。',stop_reception_first:'先に新規受付を停止し、ゲート閉を確認してください。',invalid_stock:'入力値と在庫上限を確認してください。',demo_limit:'検証版の登録枠に空きがありません。',unknown_operation:'対象の操作が見つかりません。'};
let data,stream=null,run=0,linkDown=false,pollSeq=0;
const drafts=new Map(),submitting=new Set();
let unresolved={};try{unresolved=JSON.parse(sessionStorage.getItem('fleet-unresolved-v02')||'{}')}catch{}
function saveUnresolved(){try{sessionStorage.setItem('fleet-unresolved-v02',JSON.stringify(unresolved))}catch{}}
const netNotice=document.createElement('p');netNotice.id='networkStatus';netNotice.setAttribute('role','status');netNotice.className='panel';netNotice.hidden=true;$('workspace').before(netNotice);
function flash(s){$('flash').hidden=!s;$('flash').textContent=s||'';}
async function api(path,b){const r=await (window.fleetLabLocalFetch||fetch)(path,{signal:AbortSignal.timeout(3500),cache:'no-store',...(b===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})});const j=await r.json();if(!r.ok){const e=Error(errors[j.error]||'通信または入力エラー ('+r.status+')');e.status=r.status;throw e}return j}
function writeToken(x){qrToken=x;$('decoded').textContent=x?'QRを読み取りました。模擬端末コードを選んで登録してください。':'';}
writeToken(qrToken);
$('title').textContent=appMode?'ガチャ 在庫管理アプリ':'FleetConsole Lab';
$(appMode?'app':'web').classList.add('active');
function escTime(t){return t?strip(new Date(t).toLocaleTimeString('ja-JP')):'未受信'}
function card(m){
 const op=data.operations.find(o=>o.machine===m.id);
 const p=op&&['pending','unknown'].includes(op.status)?op:null;
 const displayedView=linkDown?'stale':m.view;
 const view={stale:'状態未更新',waiting:'接続待ち',online:'接続中',offline:'通信なし'}[displayedView];const can=!linkDown&&data.role!=='viewer'&&m.view==='online'&&!p&&!unresolved[m.id]&&!submitting.has(m.id);
 const writable=can&&m.paused&&m.gateClosed;
 const d=cond=>cond?'':'disabled';
 const reason=unresolved[m.id]?'送信結果未確認。この画面からは再送しません。操作履歴を確認してください。':linkDown?'サーバーと通信できません。表示値は前回の取得値です。':m.uncertain?'補充・操作の結果が未確認です。同じ機体の記録と照合するまで再操作できません。':m.view!=='online'?(m.view==='waiting'?'初回受信が必要です':'最後の状態は現在値ではありません'):p?'操作結果を待っています':writable?'受付停止・ゲート閉を確認済み':'在庫変更前に受付を停止してください';
 const controls=data.role==='viewer'?'':'<div class="actions"><label>個数<input data-number inputmode="numeric" type="number" min="0" max="'+m.capacity+'" placeholder="例：2" '+d(writable)+'></label><button data-act="stock_set" '+d(writable)+'>在庫を設定</button><button data-act="stock_add" '+d(writable)+'>補充を登録</button></div><div class="actions"><button data-act="'+(m.paused?'resume':'pause')+'" '+d(can)+'>'+(m.paused?'受付を再開':'受付を停止')+'</button><button data-act="screen" '+d(can)+'>模擬スクショ</button></div>';
 const sim=!linkDown&&data.role==='admin'?'<div class="actions"><button data-act="heartbeat">模擬受信</button><button data-act="disconnect">模擬切断</button>'+(p?'<button class="primary" data-act="ack">'+(p.status==='unknown'?'模擬機体の結果を照合':'実機応答を模擬')+'</button>':'')+(p?.status==='pending'&&p.kind!=='screen'?'<button data-act="lose">適用して応答を落とす（模擬）</button>':'')+'</div>':'';
 const cap=!linkDown&&m.screen?'<div class="screen" role="img" aria-label="模擬スクリーンショット">SIM ▸ '+strip(m.screen.led)+'<br>在庫 '+strip(m.screen.stock)+'<br><small>'+escTime(m.screen.at)+'</small></div>':'';
 return '<article class="card" data-id="'+strip(m.id)+'" data-view="'+strip(displayedView)+'"><div class="card-top"><div><span class="label">'+strip(m.store)+' · '+strip(m.id)+' · '+strip(m.device)+'</span><h3>'+strip(m.name)+'</h3></div><span class="badge '+strip(displayedView)+'">'+strip(view)+'</span></div><div class="stats"><div><span class="label">'+(linkDown||m.uncertain?'取得済み在庫（操作未確定時は参考）':'管理在庫')+'</span><br><span class="stock">'+strip(m.stock??'—')+'</span> / '+m.capacity+'</div><div><span class="label">LED表示</span><br><span class="led">'+strip(linkDown?'----':m.led??'----')+'</span></div></div><p class="muted">受信 '+escTime(m.lastSeen)+' / A007 未取得<br>'+strip(reason)+'</p>'+(op?'<p>最新操作：'+strip(names[op.kind])+' · '+strip(names[op.status])+'</p>':'')+controls+sim+cap+'</article>';
}
function render(){
 const active=document.activeElement?.matches('[data-number]')?document.activeElement.closest('[data-id]').dataset.id:null;
 netNotice.hidden=!linkDown;netNotice.textContent=linkDown?'サーバー通信断：更新が戻るまで操作できません。':'';
 const available=data.enrollment?.availableDevices??[];
 const picker=$('claim').elements.deviceCode;
 const selected=picker.value;
 const pickerKey=available.join(',');
 if(picker.dataset.options!==pickerKey){
  picker.replaceChildren(new Option(available.length?'端末を選択':'未登録の端末なし',''),...available.map(code=>new Option(code,code)));
  picker.value=available.includes(selected)?selected:'';
  picker.dataset.options=pickerKey;
 }
 picker.disabled=linkDown||!available.length;
 $('registrationSlots').textContent=data.enrollment?'登録済み '+data.machines.length+' / '+data.enrollment.limit+'台 · 未登録 '+available.length+'台':'';
 for(const formId of ['issue','claim']){const submit=$(formId).querySelector('button[type=submit],button:not([type])');if(submit)submit.disabled=linkDown||!available.length;}
 $('loginPanel').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;
 $('admin').hidden=data.role!=='admin';$('createPanel').hidden=appMode;
 const old=$('filter').value,stores=[...new Set(data.machines.map(m=>m.store))];
 $('filter').replaceChildren(new Option('すべての店舗',''),...stores.map(s=>new Option(s,s)));
 $('filter').value=stores.includes(old)?old:'';
 const list=data.machines.filter(m=>!$('filter').value||m.store===$('filter').value);
 const ids=new Set(list.map(m=>m.id));
 $('summary').innerHTML='<span>表示 '+list.length+' / '+data.machines.length+'台</span><span>接続中 '+list.filter(m=>!linkDown&&m.view==='online').length+'台</span><span>確認待ち '+data.operations.filter(o=>ids.has(o.machine)&&['pending','unknown'].includes(o.status)).length+'件</span>';
 $('cards').innerHTML=list.map(card).join('')||'<section class="panel"><h3>機体が未登録です</h3><p>FleetConsoleで登録用QRを発行してください。</p></section>';
 for(const el of $('cards').querySelectorAll('[data-number]')){const id=el.closest('[data-id]').dataset.id;const m=data.machines.find(x=>x.id===id);const d=drafts.get(id);if(d?.rev===m.rev)el.value=d.value;else if(d){drafts.delete(id);flash('在庫の状態が更新されました。個数を入れ直してください。');} if(active===id&&!el.disabled)el.focus({preventScroll:true});}
 $('history').innerHTML=data.events.slice(0,12).map(e=>'<li>'+escTime(e.at)+' · '+strip(e.id)+' · '+strip(names[e.type]||e.type)+(e.kind?' · '+strip(names[e.kind]):'')+'</li>').join('');
}
async function refresh(quiet=false){const seq=++pollSeq;try{const next=await api('/api/fleet');if(seq!==pollSeq)return;const changed=linkDown||!quiet||JSON.stringify(next)!==JSON.stringify(data);for(const [id,opId] of Object.entries(unresolved)){if(next.operations.some(o=>o.machine===id&&o.opId===opId)){delete unresolved[id];saveUnresolved();}}data=next;linkDown=false;if(changed)render()}catch(e){if(seq!==pollSeq)return;if(e.status===410){data=null;drafts.clear();stop();netNotice.hidden=true;$('workspace').hidden=true;$('loginPanel').hidden=true;$('logout').hidden=true;flash('この検証版の公開は終了しました。');}else if(e.status===401){data=null;drafts.clear();netNotice.hidden=true;$('loginPanel').hidden=false;$('workspace').hidden=true;$('logout').hidden=true;}else if(data){linkDown=true;render()}else if(!quiet)flash('サーバーに接続できません。')}}
$('cards').oninput=e=>{if(!e.target.matches('[data-number]'))return;const id=e.target.closest('[data-id]').dataset.id;const m=data?.machines.find(x=>x.id===id);if(m)drafts.set(id,{rev:m.rev,value:e.target.value});};
$('filter').onchange=render;
$('login').onsubmit=async e=>{e.preventDefault();try{await api('/api/login',Object.fromEntries(new FormData(e.target)));e.target.reset();flash('');await refresh()}catch(e){flash(e.message)}};
$('logout').onclick=async()=>{try{await api('/api/logout',{});stop();await refresh();flash('ログアウトしました。')}catch(e){flash(e.message)}};
$('issue').onsubmit=async e=>{e.preventDefault();try{const j=await api('/api/enrollment',Object.fromEntries(new FormData(e.target)));$('issued').hidden=false;$('qrImage').src=j.png;$('manualCode').textContent=j.code;$('expiry').textContent='期限：'+escTime(j.expires)+'（1回のみ）';$('localClaim').href=j.link;flash('登録用QRを発行しました。')}catch(e){flash(e.message)}};
$('claim').onsubmit=async e=>{e.preventDefault();try{const b=Object.fromEntries(new FormData(e.target));b.manual=b.manual.trim().toUpperCase();if(!b.manual&&qrToken)b.token=qrToken;const j=await api('/api/enrollment/claim',b);writeToken('');e.target.reset();flash(j.id+'を登録しました。筐体の状態はまだ受信していません。');await refresh();}catch(e){flash(e.message)}};
$('cards').onclick=async e=>{
 const btn=e.target.closest('button[data-act]');if(!btn||btn.disabled||linkDown||!data)return;
 const box=btn.closest('[data-id]'),m=data.machines.find(x=>x.id===box.dataset.id),act=btn.dataset.act,url='/api/fleet/'+m.id;
 if(submitting.has(m.id))return;
 const mutation=!['heartbeat','disconnect','ack','lose'].includes(act);let sent=null;
 submitting.add(m.id);btn.disabled=true;
 try{let msg='';
  if(act==='heartbeat'||act==='disconnect'){await api(url+'/heartbeat',{disconnect:act==='disconnect'});msg=act==='disconnect'?'模擬切断しました。':'筐体の受信を模擬しました。';}
  else if(act==='ack'||act==='lose'){const p=data.operations.find(x=>x.machine===m.id&&['pending','unknown'].includes(x.status));const o=await api(url+'/ack',{opId:p?.opId,lose:act==='lose'});msg=act==='lose'?'模擬機体では反映。画面には応答を返していません。':'模擬結果：'+(names[o.status]||o.status)}
  else{const input=box.querySelector('[data-number]');const b={opId:crypto.randomUUID(),kind:act,expectedRev:m.rev};if(act.startsWith('stock_')){if(!input.value)throw Error('個数を入力してください。');b.value=Number(input.value)}sent=b.opId;await api(url+'/ops',b);drafts.delete(m.id);msg='送信待ち。筐体の確認結果が返るまで値は変わりません。';}
  flash(msg);
 }catch(e){if(!e.status||e.status>=500){if(mutation&&sent){unresolved[m.id]=sent;saveUnresolved();}linkDown=true;render();}flash(e.status&&e.status<500?e.message:'操作の結果を確認できません。再操作せず状態を確認してください。');}
 finally{submitting.delete(m.id);await refresh();}
};
function stop(){run++;if(stream){for(const t of stream.getTracks())t.stop();stream=null}$('video').hidden=true;$('stopCamera').hidden=true;}
$('stopCamera').onclick=stop;
$('camera').onclick=async()=>{
 try{stop();const session=run; if(!navigator.mediaDevices?.getUserMedia||!window.jsQR)throw Error('この環境ではカメラを使えません。登録コードを手入力してください。');
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});const v=$('video');v.srcObject=stream;v.hidden=false;$('stopCamera').hidden=false;await v.play();
 const c=document.createElement('canvas'),cx=c.getContext('2d',{willReadFrequently:true});
 function tick(){if(session!==run)return;if(v.videoWidth){c.width=480;c.height=Math.round(v.videoHeight*480/v.videoWidth);cx.drawImage(v,0,0,c.width,c.height);const img=cx.getImageData(0,0,c.width,c.height);const q=window.jsQR(img.data,img.width,img.height);if(q){try{const u=new URL(q.data);const k=new URLSearchParams(u.hash.slice(1)).get('t');if(u.origin!==location.origin||u.pathname!=='/claim'||!k||!/^[A-Za-z0-9_-]{24}$/.test(k))throw Error();writeToken(k);$('claim').elements.manual.value='';flash('登録用QRを読み取りました。');stop();return;}catch{flash('この検証環境の登録用QRではありません。');stop();return;}}}setTimeout(tick,170)}
 tick();
 }catch(e){stop();flash(e.name==='NotAllowedError'?'カメラが許可されていません。コードを手入力してください。':e.message)}
};
window.addEventListener('pagehide',stop);
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
refresh();setInterval(()=>{if(!document.hidden&&data)refresh(true)},6000);
