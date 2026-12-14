(() => {
'use strict';
const MODE='__FLEET_MODE__', WORKER=MODE==='worker', DEFAULT_HOST='__FLEET_LAN_DEFAULT__';
const TOPIC='gacha-fleet-live-v1', TRANSPORT='fleetTransport';
const frameIds=['fleet-home','fleet-stock','fleet-mobile'];
const storageKey='gacha.fleet.live.lan.v1';
const labels={sale_started:'販売開始',countdown_end:'カウント終了',dispensed:'排出判定（在庫減算）',dispense_failed:'排出エラー',stock_set:'管理在庫変更',key_sent:'ETVキー送信',esp_hello:'ESP起動情報'};
const controls={press:['ok','minus','plus','back'],key:['1','2']};
let cfg={host:DEFAULT_HOST,key:''}, timer, generation=0, busy=false, inPoll=false;
let newestVisible={state:blank('setup','接続設定が必要'),result:null};
let last=null, serial=0;
const waiting=new Map();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const str=(v,n=125)=>typeof v==='string'?v.slice(0,n):'';
const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
function hostFor(input) {
  const r=/^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):8080\/?$/.exec(str(input,80).trim());
  if(!r)return '';
  const a=r.slice(1).map(Number);
  if(a.some((v,i)=>v>255||String(v)!==r[i+1])||a[3]===0||a[3]===255)return '';
  if(!(a[0]===10||(a[0]===192&&a[1]===168)||(a[0]===172&&a[1]>=16&&a[1]<=31)))return '';
  return 'http://'+a.join('.')+':8080';
}
function blank(status,reason) {return {status,reason,stock:null,sold:null,led:null,valid:false,fw:null,boot:null,mono:null,hidAuto:null,gate:null,sale:null,ready:false,pending:false,audit:false,reconcile:false,counted:null,menu:false,keys:null,credit:null,lastAt:null,events:[],eventError:false,canWrite:false,hidAutoCapable:false};}
function messageView(force=false) {
  const safe={type:TOPIC,kind:'state',mode:MODE,host:WORKER?'':cfg.host,configured:WORKER||!!cfg.key,busy,force,...newestVisible};
  for(const id of frameIds){
    const w=document.getElementById(id)?.contentWindow;
    if(w)w.postMessage(safe,'*');
  }
}
function publish(state) {newestVisible.state=state;messageView();}
function result(phase,text,note='') {newestVisible.result={phase,text,note,at:Date.now()};messageView();}
function workerRequest(method,path,body) {
  return new Promise((resolve,reject)=>{
    const id=++serial;
    const handle=setTimeout(()=>{waiting.delete(id);reject(new Error('Workerの応答がありません'));},4500);
    waiting.set(id,m=>{clearTimeout(handle);resolve({http:m.http,data:m.data});});
    window.parent.postMessage({fleetTransport:'v1',type:'request',id,method,path,body},'*');
  });
}
async function req(method,path,body,conf=cfg) {
  if(WORKER)return workerRequest(method,path,body);
  if(!hostFor(conf.host)||!conf.key)throw Error('接続先とAPIキーを入力してください');
  const signal=AbortSignal.timeout(3300);
  const res=await fetch(conf.host+'/api/v1'+path,{method,signal,headers:{'X-Api-Key':conf.key,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
  return {http:res.status,data:await res.json().catch(()=>null)};
}
function validHTTP(r) {return !!r&&r.http>=200&&r.http<300&&r.data&&typeof r.data==='object';}
function eventsOf(r) {return validHTTP(r)&&Array.isArray(r.data.events)?r.data.events.filter(x=>x&&typeof x==='object').slice(0,30):null;}
function ledOf(d,s) {
  const v=d?.text??d?.ram??s?.ram;
  return typeof v==='string'&&/^[a-z0-9? _-]{4}$/i.test(v)?v:null;
}
function cleanEvent(x) {
  const name=str(x.ev)||str(x.cmd)||str(x.t)||'イベント';
  const detail=[str(x.detail),str(x.r),number(x.stock)!==null?'在庫 '+x.stock:'',number(x.sold)!==null?'販売 '+x.sold+'件':''].filter(Boolean).join(' · ');
  return {time:number(x.phone),name:labels[name]||name,detail};
}
function toState(snap,disp,raw) {
  const s=snap?.status;
  if(!s||typeof s!=='object'||!Number.isFinite(snap?.statusAgeMs)||snap.statusAgeMs<0||snap.statusAgeMs>=5000||snap.online===false){
    const z=blank('offline','Androidから新しいESPデータが届いていません');
    return {...z,events:(raw||[]).slice(0,10).map(cleanEvent),eventError:raw===null};
  }
  const d=validHTTP(disp)?disp.data:null;
  const led=ledOf(d,s);
  const valid=!!led&&(d?.valid===true||d?.valid===15||(!d&&s.valid===15))&&!led.includes('?');
  const gate=typeof s.gate==='boolean'?s.gate:null;
  const sale=str(s.sale,40)||null;
  const pending=s.pending===true, menu=s.menu===true, credit=number(s.credit);
  return {status:'online',reason:str(snap.link)||'ESP接続中',stock:s.counted===false?null:number(s.stock),sold:number(s.sold),led,valid,
    fw:str(s.fw,30)||str(snap.hello?.fw,30)||null, boot:number(s.boot)??number(snap.hello?.boot),mono:number(s.mono),hidAuto:typeof s.hidAuto==='boolean'?s.hidAuto:null,
    gate,sale,ready:s.ready===true,pending,audit:s.audit===true,reconcile:s.reconcile===true,counted:typeof s.counted==='boolean'?s.counted:null,menu,keys:str(s.keys,4)||null,credit,
    lastAt:Date.now()-snap.statusAgeMs,events:(raw||[]).slice(0,10).map(cleanEvent),eventError:raw===null,
    canWrite:sale==='idle'&&!pending&&!menu&&credit===0,hidAutoCapable:WORKER?snap.hidAutoCapable===true:true};
}
async function stateReads(conf) {
  const settle=await Promise.allSettled([req('GET','/status',null,conf),req('GET','/display',null,conf),req('GET','/events?limit=30',null,conf)]);
  const val=i=>settle[i].status==='fulfilled'?settle[i].value:null;
  return [val(0),val(1),eventsOf(val(2))];
}
async function poll() {
  if(inPoll||busy)return;
  if(!WORKER&&!cfg.key){last=null;publish(blank('setup','LANの接続先とAPIキーを設定してください'));return;}
  const g=generation, conf=cfg;
  inPoll=true;
  try {
    const [s,d,raw]=await stateReads(conf);
    if(g!==generation||busy)return;
    if(!validHTTP(s)){
      last=null;
      publish(blank(s?.http===401||s?.http===403?'auth':'offline',s?.http===401||s?.http===403?'認証が通っていません':'筐体APIに接続できません'));
      return;
    }
    last=toState(s.data,d,raw);
    publish(last);
  } finally {inPoll=false;}
}
function eventKey(e) {
  if(number(e.boot)!==null&&number(e.seq)!==null)return 'seq:'+e.boot+':'+e.seq;
  return JSON.stringify([e.phone,e.t,e.cmd,e.ev,e.r,e.detail,e.id]);
}
function unpack(op) {
  if(!op||typeof op!=='object')return null;
  if(op.kind==='press'&&controls.press.includes(op.value))return {path:'/press',body:{key:op.value,ms:300},code:'PRESS',name:'WEB100 '+op.value};
  if(op.kind==='key'&&controls.key.includes(op.value))return {path:'/key',body:{key:op.value},code:'KEY',name:'ETV '+op.value};
  if(op.kind==='hidauto'&&typeof op.value==='boolean')return {path:'/hidauto',body:{enabled:op.value},code:'HIDAUTO',name:'自動送信 '+(op.value?'ON':'OFF')};
  if(!WORKER&&op.kind==='stock'&&Number.isInteger(op.value)&&op.value>=0&&op.value<=9999)return {path:'/stock',body:{set:op.value},code:'RECONCILE',name:'管理在庫 '+op.value+'個'};
  return null;
}
async function command(op){
  const c=unpack(op);
  if(!c||busy)return;
  if(!last||last.status!=='online'){result('blocked','未送信：実機の最新状態がありません');return;}
  const g=generation, conf=cfg;
  busy=true;
  result('checking','送信前確認：'+c.name);
  let attempted=false, immediate=false;
  try{
    const [pre,d0,raw0]=await stateReads(conf);
    if(g!==generation)return;
    if(!validHTTP(pre)||raw0===null){result('blocked','未送信：状態またはイベント履歴を確認できません');return;}
    const before=toState(pre.data,d0,raw0);
    last=before; publish(before);
    const manualKey=c.code==='PRESS'||c.code==='KEY';
    const idle=before.status==='online'&&before.sale==='idle'&&!before.pending&&(before.credit===0||before.credit===null)&&(manualKey||!before.menu);
    if(!idle){result('blocked','未送信：待機中の実機を確認できません');return;}
    // When already inside the WEB100 settings, do not press OK on labels that can clear totals or run the motor.
    if(op.kind==='press'&&op.value==='ok'&&(!before.valid||/^A00[8B]$/i.test(before.led||''))){
      result('blocked','未送信：LEDが不明、または禁止メニュー A008／A00B です');return;
    }
    if(c.code==='HIDAUTO'){
      if(!before.hidAutoCapable||!before.canWrite||before.boot===null||before.mono===null||!before.valid||!/^\d{4}$/.test(before.led||'')){
        result('blocked','未送信：自動キーの変更には対応APKと待機中の確実なLED表示が必要です');return;
      }
      if(before.hidAuto===op.value){result('response','設定は既に '+(op.value?'ON':'OFF')+'。新たな指示は送信していません。');return;}
    }
    const baseline=new Set(raw0.map(eventKey));
    const sentAt=Date.now();
    attempted=true;
    const accepted=await req('POST',c.path,c.body,conf);
    if(g!==generation)return;
    if(!validHTTP(accepted)||accepted.data.ok!==true){
      result('rejected','受付なし：HTTP '+accepted.http, str(accepted.data?.message)||str(accepted.data?.error));return;
    }
    immediate=true;
    result('accepted','受付：HTTP '+accepted.http+' · '+c.name,'実機での完了とは別。応答を待っています。');
    const id=str(accepted.data.id,60);
    const cmdString=c.code==='PRESS'?'PRESS '+(controls.press.indexOf(op.value)+1)+' 300':c.code==='KEY'?'KEY '+op.value:c.code==='HIDAUTO'?'HIDAUTO '+(+op.value):'RECONCILE '+op.value;
    const deadline=sentAt+(WORKER?16000:11000);
    let seen=null, changed=null, fresh=before;
    while(Date.now()<deadline&&g===generation){
      await sleep(1000);
      if(g!==generation)return;
      const [s,d,items]=await stateReads(conf);
      if(validHTTP(s)){fresh=toState(s.data,d,items);last=fresh;publish(fresh);}
      else {last=null;publish(blank('offline','実機の状態が取得できません'));}
      if(fresh.boot!==null&&before.boot!==null&&fresh.boot!==before.boot){result('unknown','受け付け後にESPが再起動。結果不明','同じ指示は自動で再送しません。');return;}
      const recent=(items||[]).filter(x=>!baseline.has(eventKey(x)));
      if(!seen){
        if(WORKER)seen=recent.find(x=>x.t==='res'&&((id&&str(x.id)===id)||(!x.id&&x.cmd===c.name)))||null;
        else {
          const other=recent.some(x=>x.t==='cmd'&&(str(x.cmd).startsWith(c.code+' ')&&x.cmd!==cmdString));
          if(!other)seen=recent.find(x=>x.t==='res'&&x.cmd===c.code)||null;
        }
      }
      if(fresh.status==='online'&&fresh.valid&&before.valid&&fresh.led!==before.led)changed=before.led+' → '+fresh.led;
      if(seen){
        const physical=changed&&op.kind==='press'?'LEDの変化を観測：'+changed:'';
        const observed=c.code==='RECONCILE'&&fresh.status==='online'&&fresh.stock===op.value&&!fresh.audit&&!fresh.reconcile?'在庫を状態で読み戻し：'+fresh.stock+'個':c.code==='HIDAUTO'&&fresh.status==='online'&&fresh.boot===before.boot&&fresh.mono!==null&&fresh.mono>before.mono&&fresh.hidAuto===op.value?'自動送信設定を状態で読み戻し：'+(fresh.hidAuto?'ON':'OFF'):'';
        if(WORKER){
          if(c.code==='HIDAUTO'){
            const r=str(seen.r)||'詳細なし';
            if(observed){result('verified','設定値を読み戻し：自動送信 '+(op.value?'ON':'OFF'),'端末の返信：'+r+'。再起動後の保持は未確認。');return;}
            if(/失敗|未接続|期限|待機|実行なし|拒否|not_idle|expired|failed/i.test(r)){result('rejected','変更できませんでした',r);return;}
            result('response','端末の返信：'+r,'状態からON／OFFの読み戻しを確認中。');
          } else {
            result('response','端末の返信：'+(str(seen.r)||'詳細なし'),physical||'送信応答と実機の反応は別です。');
            if(op.kind!=='press'||physical||Date.now()>sentAt+8000)return;
          }
        } else {
          result('response','新着ESP応答：res '+c.code+' '+(str(seen.r)||'詳細なし'),physical||observed||'ESP応答は受信しました。物理動作は未確認。');
          if(str(seen.r)!=='OK'||physical||observed||c.code==='KEY'||Date.now()>sentAt+4800)return;
        }
      }
    }
    if(c.code==='HIDAUTO')result('unknown','受付後、設定の読み戻し未確認','自動で再送しません。画面を更新して現在値を確認してください。');
    else if(!seen)result('unknown','受付済み・対応する応答を確認できません',changed?'LEDの変化を観測：'+changed+'（応答の対応は不明）':'自動再送はしません。');
  }catch(e){
    result(attempted?'unknown':'blocked',attempted?(immediate?'受付後の確認に失敗':'送信結果不明'):'未送信：事前確認に失敗',
      attempted?'再送せず状態と履歴を確認してください。':'LANの接続・認証を確認してください。');
  }finally{busy=false;messageView();void poll();}
}
if(!WORKER){
  try {
    const d=JSON.parse(localStorage.getItem(storageKey)||'null');
    if(d&&hostFor(d.host)&&typeof d.key==='string'&&d.key.length<=128)cfg={host:hostFor(d.host),key:d.key};
  }catch{}
}
window.addEventListener('message',e=>{
  const m=e.data;
  if(!m||typeof m!=='object')return;
  if(WORKER&&e.source===window.parent&&m[TRANSPORT]==='v1'&&m.type==='response'&&Number.isSafeInteger(m.id)&&Number.isInteger(m.http)){
    const f=waiting.get(m.id);if(f){waiting.delete(m.id);f(m);}return;
  }
  if(m.type!==TOPIC||!frameIds.some(id=>document.getElementById(id)?.contentWindow===e.source))return;
  if(m.kind==='get'){messageView();return;}
  if(!WORKER&&m.kind==='config'&&!busy){
    const host=hostFor(m.host), key=str(m.key,129).trim();
    if(!host||!key||key.length>128){result('blocked','LANの接続先（プライベートIPv4、8080番）とAPIキーを確認してください');return;}
    cfg={host,key};generation++;last=null;newestVisible.result=null;
    try{localStorage.setItem(storageKey,JSON.stringify(cfg));}catch{result('response','このブラウザでは設定を保存できません','ページを閉じるまで有効です。');}
    publish(blank('connecting','接続を確認中'));void poll();return;
  }
  if(!WORKER&&m.kind==='clear'&&!busy){
    cfg={host:DEFAULT_HOST,key:''};generation++;last=null;newestVisible.result=null;
    try{localStorage.removeItem(storageKey);}catch{}
    publish(blank('setup','接続設定を消去しました'));return;
  }
  if(m.kind==='command')void command(m.operation);
  if(m.kind==='refresh')void poll();
});
frameIds.forEach(id=>document.getElementById(id)?.addEventListener('load',()=>messageView()));
timer=setInterval(poll,2800);
window.addEventListener('pagehide',()=>{clearInterval(timer);});
void poll();
})();
