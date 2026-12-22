(() => {
'use strict';
const TOPIC='gacha-fleet-live-v1';
const VERSION='Fleet Console · LIVE / 1台';
const listeners=new Set();
let update=null, panel, host, key, count, notice, stats, log, current, pressMs, doneField, deviceLog, sessionLog;
const transactions=[];
let previousHost=null;
const tell=(kind,extra={})=>window.parent.postMessage({type:TOPIC,kind,...extra},'*');
const controls=[];
function node(tag,opts={},txt=''){
  const x=document.createElement(tag);
  for(const [k,v] of Object.entries(opts)){
    if(k==='className')x.className=v;
    else x.setAttribute(k,v);
  }
  if(txt)x.textContent=txt;
  return x;
}
function button(label,action,cl='fl-button',id=''){
  const b=node('button',{className:cl,type:'button',...(id?{id}:{})},label);
  b.addEventListener('click',action);return b;
}
function op(label,kind,value,id){
  const b=button(label,()=>{
    if(kind==='hidauto'&&!window.confirm('実機のETV自動キー送信を '+(value?'ON':'OFF')+' にしますか？'))return;
    if(kind==='press'&&!pressMs?.checkValidity()){pressMs?.reportValidity();return;}
    tell('command',{operation:{kind,value,...(kind==='press'?{ms:pressMs.valueAsNumber}:{})}});
  },'fl-button',id);
  controls.push({b,kind});return b;
}
function open(){
  if(!panel)mount();
  if(!panel.open)panel.showModal();
  tell('get');
}
function mount(){
  const css=node('style');
  css.textContent=[
    '.fl-dialog{color:#1b1b21;background:#fffdfa;border:2px solid #202027;border-radius:18px;width:min(760px,calc(100% - 22px));max-height:calc(100% - 24px);margin:auto;padding:0;box-shadow:6px 6px 0 #23232a;overflow:auto;font:14px/1.5 system-ui,sans-serif;box-sizing:border-box}',
    '.fl-dialog::backdrop{background:#151523a6}.fl-wrap{padding:19px}.fl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}.fl-head h2{font-size:clamp(17px,3vw,24px);margin:0 0 3px;line-height:1.15}.fl-eyebrow{color:#56536a;font-size:11px;font-weight:800;letter-spacing:.13em}.fl-tags{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.fl-tag{border:1px solid #24232b;border-radius:99px;background:#ffe095;padding:1px 8px;font-weight:750;font-size:11px}.fl-tag[data-online="true"]{background:#b4f4da}.fl-block{background:#faf8fd;border:1px solid #ddd9ea;border-radius:12px;padding:12px;margin:10px 0}.fl-block h3{font-size:13px;margin:0 0 8px}.fl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(106px,1fr));gap:7px}.fl-stat{border:1px solid #e6e2ef;border-radius:8px;background:white;padding:6px 8px;min-width:0}.fl-stat b{display:block;font-size:18px;overflow-wrap:anywhere}.fl-stat small,.fl-sub{font-size:11px;color:#545365}.fl-led b{font-family:ui-monospace,monospace;letter-spacing:.08em}.fl-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:5px}.fl-button{cursor:pointer;border:1px solid #24232b;border-radius:8px;background:#fff;padding:5px 8px;min-height:32px;color:#1b1b21;font:700 12px system-ui}.fl-button:hover:not(:disabled){background:#efeaff}.fl-button:focus-visible,input:focus-visible{outline:2px solid #7154ce;outline-offset:2px}.fl-button:disabled{cursor:not-allowed;opacity:.46}.fl-action{background:#ffdd6d}.fl-close{min-width:35px}.fl-form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px}.fl-form label{display:grid;gap:3px;font-size:11px;font-weight:700;flex:1;min-width:130px}.fl-input{max-width:100%;min-width:0;box-sizing:border-box;padding:6px;border:1px solid #aaa5bb;border-radius:7px;background:#fff;font:13px system-ui;color:#151525}.fl-count{width:90px}.fl-status{display:block;color:#302455;font-size:13px;white-space:normal;overflow-wrap:anywhere}.fl-events{padding:0 0 0 20px;margin:6px 0 0;max-height:140px;overflow:auto}.fl-events li{font-size:11px;margin:3px 0;overflow-wrap:anywhere}.fl-live-mc{color:#45328a;display:block;white-space:normal;line-height:1.15;font-size:10px;font-weight:800}.fl-live-mc:empty{display:none}.fl-inventory-shortcut{display:flex;position:relative;z-index:2;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:10px;padding:8px 10px;border:1px solid #272530;border-radius:9px;background:#e7ddff;font:700 12px system-ui;color:#242232}.fl-inventory-shortcut span{flex:1}.fl-wrap [hidden]{display:none!important}@media(max-width:500px){.fl-wrap{padding:12px}.fl-block{padding:8px}.fl-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('');
  document.head.append(css);
  panel=node('dialog',{className:'fl-dialog','aria-labelledby':'fleet-live-title',id:'fleet-live-dialog'});
  panel.addEventListener('close',()=>{if(key)key.value='';});
  const wrap=node('div',{className:'fl-wrap'}), head=node('div',{className:'fl-head'}), titleBox=node('div');
  titleBox.append(node('div',{className:'fl-eyebrow'},VERSION),node('h2',{id:'fleet-live-title'},'M-01 · __FLEET_DEVICE_LABEL__'));
  const tags=node('div',{className:'fl-tags'});
  current=node('span',{className:'fl-tag','aria-live':'polite',id:'fleet-connect-state'},'データなし');
  tags.append(current,node('span',{className:'fl-tag'},'WEB100 · 1レーン'));
  titleBox.append(tags);
  head.append(titleBox,button('閉じる',()=>panel.close(),'fl-button fl-close','fleet-live-close'));
  wrap.append(head);
  const statBox=node('div',{className:'fl-block'});
  stats=node('div',{className:'fl-grid'});
  const rowLabels=['管理在庫','ESP累計販売','WEB100 LED','受付指示','販売状態','ETV自動キー送信','FW / 起動番号','最終データ時刻','4ボタン入力','キー送信回数','ESP稼働時間','DONE排出待機','受付停止設定'];
  for(let i=0;i<rowLabels.length;i++){
    const cell=node('div',{className:'fl-stat'+(i===2?' fl-led':'')});
    cell.append(node('small',{},rowLabels[i]),node('b',{id:'fl-stat-'+i},'—'));
    stats.append(cell);
  }
  statBox.append(stats,node('p',{className:'fl-sub'},'管理在庫はESPの値です。A007・実在庫・売上金額は推定しません。受付指示は物理ゲートの動作確認ではありません。'));
  wrap.append(statBox);
  const cfg=node('form',{className:'fl-block fl-form',id:'fleet-live-config'});
  host=node('input',{className:'fl-input',id:'fleet-lan-host',required:'',placeholder:'AndroidのLAN接続先（ポート8080）',inputmode:'url',autocomplete:'off',maxlength:'80'});
  key=node('input',{className:'fl-input',id:'fleet-lan-key',required:'',type:'password',autocomplete:'off',maxlength:'128',placeholder:'筐体のAPIキー'});
  const hlabel=node('label',{for:'fleet-lan-host'},'AndroidのLAN接続先'),klabel=node('label',{for:'fleet-lan-key'},'APIキー（このブラウザにだけ保存）');
  hlabel.append(host);klabel.append(key);
  const save=node('button',{className:'fl-button fl-action',type:'submit'},'保存して接続');
  cfg.append(hlabel,klabel,save,button('保存を消去',()=>{key.value='';tell('clear');}));
  cfg.addEventListener('submit',e=>{e.preventDefault();const secret=key.value;key.value='';tell('config',{host:host.value,key:secret});});
  wrap.append(cfg);
  const ops=node('div',{className:'fl-block'});
  ops.append(node('h3',{},'WEB100のボタン'));
  pressMs=node('input',{className:'fl-input fl-count',id:'fleet-press-ms',type:'number',min:'20',max:'3000',step:'1',value:'300',required:''});
  const msl=node('label',{for:'fleet-press-ms'},'押す時間（ミリ秒）');msl.append(pressMs);ops.append(msl);
  const keys=node('div',{className:'fl-actions'});
  keys.append(op('OK','press','ok','fleet-press-ok'),op('−','press','minus','fleet-press-minus'),op('＋','press','plus','fleet-press-plus'),op('BACK','press','back','fleet-press-back'),button('状態更新',()=>tell('refresh')));
  ops.append(keys,node('h3',{},'ETVへのキー送信'));
  const etv=node('div',{className:'fl-actions'});
  ['1 赤：決済','2 緑：排出','3 青：売切','4 紫：予備'].forEach((label,i)=>etv.append(op('ETV '+label,'key',String(i+1),'fleet-etv-'+(i+1))));
  for(const s of ['2','3']){
    const b=button('1 → '+s+' を連続送信',()=>{
      if(window.confirm('ETVにキー1を送り、ESPの送信応答を確認できた場合だけ、続けてキー'+s+'を送りますか？'))tell('sequence',{second:s});
    },'fl-button','fleet-sequence-'+s);
    controls.push({b,kind:'sequence'});etv.append(b);
  }
  ops.append(etv,node('p',{className:'fl-sub'},'連続送信は1のESP応答を確認してから0.8秒待ちます。ETVの演出が動いたことは別に確認してください。'));
  const stockOps=node('div',{className:'fl-actions',id:'fleet-stock-ops'});
  count=node('input',{className:'fl-input fl-count',id:'fleet-stock-value','aria-label':'ESP管理在庫の個数',type:'number',min:'0',max:'9999',step:'1',placeholder:'個数',required:''});
  const reqStock=mode=>{
    const n=count.valueAsNumber;
    if(!Number.isInteger(n)||n<(mode==='add'?1:0)||n>9999){count.reportValidity();return;}
    const text=mode==='add'?'ESP管理在庫を '+n+' 個増やしますか？':'ESP管理在庫を '+n+' 個で確定しますか？';
    if(!window.confirm(text+' WEB100のA007は変更しません。'))return;
    tell('command',{operation:{kind:'stock',mode,value:n,expectedStock:update?.state?.observedStock}});
  };
  stockOps.append(count);
  for(const [mode,label] of [['set','個数を設定'],['add','補充分を加える']]){
    const b=button(label,()=>reqStock(mode),'fl-button fl-action','fleet-stock-'+mode);
    controls.push({b,kind:'stock'});stockOps.append(b);
  }
  const gateOps=node('div',{className:'fl-actions'});
  for(const [paused,label] of [[true,'新規受付を一時停止'],[false,'新規受付を再開']]){
    const b=button(label,()=>{if(window.confirm(label+'しますか？'))tell('command',{operation:{kind:'pause',value:paused}});},'fl-button',paused?'fleet-pause':'fleet-resume');
    controls.push({b,kind:'pause'});gateOps.append(b);
  }
  const doneOps=node('div',{className:'fl-actions'});
  doneField=node('input',{type:'number',min:'5',max:'600',step:'1',required:'',className:'fl-input fl-count',id:'fleet-done-seconds',placeholder:'秒数'});
  const db=button('DONE秒数を設定',()=>{
   if(!doneField.checkValidity()){doneField.reportValidity();return;}
   if(window.confirm('排出待機を '+doneField.valueAsNumber+' 秒に変更しますか？'))tell('command',{operation:{kind:'done',value:doneField.valueAsNumber}});
  },'fl-button','fleet-done-set');
  controls.push({b:db,kind:'done'});doneOps.append(doneField,db);
  const autoOps=node('div',{className:'fl-actions'});
  autoOps.append(op('ETV自動キー送信をON','hidauto',true,'fleet-auto-on'),op('ETV自動キー送信をOFF','hidauto',false,'fleet-auto-off'));
  ops.append(node('p',{className:'fl-sub'},'販売開始時の1／ハンドル操作の2をETVへ自動送信する設定です。設定ボタン自体はキーを送りません。'),
    autoOps,node('p',{className:'fl-sub',id:'fleet-auto-note','aria-live':'polite'}));
  ops.append(node('h3',{},'管理在庫・受付・排出待機'),stockOps,gateOps,doneOps,
    node('p',{className:'fl-sub',id:'fleet-worker-note'},'Cloudflareでの在庫変更は、対応APKで受付停止・ゲート閉を確認した場合に限ります。'));
  const supportedText=node('p',{className:'fl-sub',id:'fleet-relay-note','aria-live':'polite'});
  ops.append(supportedText);
  const typed=node('input',{type:'text',maxlength:'42',className:'fl-input',id:'fleet-typed-command',placeholder:'例：STATUS / DONE 30 / PRESS 4 300 / KEY 2'});
  const parse=raw=>{
    if(raw==='STATUS')return {kind:'refresh'};
    let m=/^DONE ([0-9]{1,3})$/.exec(raw);if(m&&Number(m[1])>=5&&Number(m[1])<=600)return {kind:'done',value:Number(m[1])};
    m=/^PRESS ([1-4])(?: ([0-9]{1,4}))?$/.exec(raw);if(m&&Number(m[2]||300)>=20&&Number(m[2]||300)<=3000)return {kind:'press',value:['ok','minus','plus','back'][Number(m[1])-1],ms:Number(m[2]||300)};
    m=/^KEY ([1-4])$/.exec(raw);if(m)return {kind:'key',value:m[1]};
    m=/^HIDAUTO ([01])$/.exec(raw);if(m)return {kind:'hidauto',value:m[1]==='1'};
    m=/^PAUSE ([01])$/.exec(raw);if(m)return {kind:'pause',value:m[1]==='1'};
    return null;
  };
  const cmdBox=node('div',{className:'fl-block',id:'fleet-typed-ops'});
  const typedLabel=node('label',{for:'fleet-typed-command'},'コマンド（対応形式のみ）');typedLabel.append(typed);
  cmdBox.append(typedLabel,button('確認して送信',()=>{
   const parsed=parse(typed.value.trim().toUpperCase());
   if(!parsed){notice.textContent='対応形式：STATUS / DONE / PRESS / KEY / HIDAUTO / PAUSE。その他は昨日のLANコンソールで確認してください。';return;}
   if(parsed.kind==='refresh'){tell('refresh');return;}
   if(window.confirm('実機へ '+typed.value.trim().toUpperCase()+' を送りますか？'))tell('command',{operation:parsed});
  }));
  ops.append(cmdBox);
  const webhook=node('div',{className:'fl-block',id:'fleet-webhook-lan'});
  const url=node('input',{type:'text',maxlength:'600',className:'fl-input',placeholder:'http(s)://… ／ 空欄で停止',id:'fleet-webhook-url'});
  const wl=node('label',{for:'fleet-webhook-url'},'Webhook（LAN版）');wl.append(url);
  webhook.append(wl,button('接続状態を確認',()=>tell('webhook',{action:'read'})),button('設定を保存',()=>{
    const v=url.value.trim();
    if(v&&!/^https?:\/\//.test(v)){notice.textContent='Webhook URLは http:// または https:// から入力してください。';return;}
    if(window.confirm(v?'指定の外部URLに今後のイベントを送りますか？':'Webhookへの送信を停止しますか？')){tell('webhook',{action:'write',url:v});url.value='';}
  }));
  ops.append(webhook);
  notice=node('div',{className:'fl-status','aria-live':'polite',id:'fleet-command-result'},'HTTPの受付とESP応答をここに表示します。');
  ops.append(notice);
  wrap.append(ops);
  const recent=node('section',{className:'fl-block'});
  recent.append(node('h3',{},'Cloudflareの操作履歴'));
  log=node('ul',{className:'fl-events',id:'fleet-recent-events'});
  deviceLog=node('ul',{className:'fl-events',id:'fleet-device-events'});
  sessionLog=node('ul',{className:'fl-events',id:'fleet-ui-log'});
  recent.append(log,node('h3',{},'ESP実機のイベント・結果'),deviceLog,node('h3',{},'この画面の送受信ログ'),sessionLog);
  wrap.append(recent);panel.append(wrap);document.body.append(panel);
  render();
}
const clock=v=>typeof v==='number'?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(v)+' JST':'—';
function render(){
  if(!panel)return;
  const s=update?.state, online=s?.status==='online';
  const text=online?'● 実機オンライン':s?.status==='setup'?'接続未設定':s?.status==='auth'?'認証エラー':s?.status==='connecting'?'接続中':'オフライン／データなし';
  current.textContent=text;current.dataset.online=String(online);current.title=s?.reason||'';
  const sale={idle:'待機',countdown:'カウント中',candidate:'開始を検知中',waiting:'排出判定待ち',failed:'障害'};
  const values=[
    online&&s.stock!==null?s.stock+'個':'—',
    online&&s.sold!==null?s.sold+'件':'—',
    online&&s.led?s.led+(s.valid?'':' (一部不明)'):'—',
    online&&s.gate!==null?(s.gate?'受付可':'閉'):'—',
    online?(sale[s.sale]||s.sale||'—')+(s.audit||s.reconcile?' / 要照合':''):'—',
    online&&s.hidAuto!==null?(s.hidAuto?'ON':'OFF'):'—',
    online?(s.fw||'—')+' / '+(s.boot??'—'):'—',
    online?clock(s.lastAt):'—',
    online&&s.keys?s.keys.split('').map((k,i)=>'K'+(i+1)+'：'+(k==='H'?'離している':k==='L'?'押下':'不明')).join(' / '):'—',
    online&&Number.isInteger(s.keysSent)?s.keysSent+'回':'—',
    online&&Number.isInteger(s.uptime)?s.uptime+'秒':'—',
    online&&Number.isInteger(s.doneMs)?s.doneMs/1000+'秒':'—',
    online&&typeof s.paused==='boolean'?(s.paused?'停止':'停止なし'):'—'];
  values.forEach((v,i)=>{if(stats.children[i].lastChild.textContent!==v)stats.children[i].lastChild.textContent=v;});
  if(update?.host!==previousHost){if(document.activeElement!==host)host.value=update?.host||'';previousHost=update?.host;}
  key.placeholder=update?.configured?'設定済み・変更時に入力':'筐体のAPIキー';
  const isWorker=update?.mode==='worker';
  panel.querySelector('#fleet-live-config').hidden=isWorker;
  panel.querySelector('#fleet-webhook-lan').hidden=isWorker;
  panel.querySelector('#fleet-worker-note').hidden=!isWorker;
  const relayDenied=['stock','pause','done'].filter(k=>isWorker&&!s?.relay?.[k]);
  panel.querySelector('#fleet-relay-note').textContent=relayDenied.length?'中継APK未対応または状態未取得：'+relayDenied.map(k=>({stock:'在庫変更',pause:'受付設定',done:'DONE秒数'})[k]).join('／'):'端末が対応を通知しています。';
  const idle=online&&s.sale==='idle'&&!s.pending&&(s.credit===0||s.credit===null);
  const autoBlock=update?.busy?'操作結果を確認中です。':update?.hidAutoBlock??'実機の最新状態を取得できていません。';
  const autoNote=panel.querySelector('#fleet-auto-note');
  const autoText=autoBlock?'変更できません：'+autoBlock:'変更できます。送信後、ESPの設定値を読み戻します。';
  if(autoNote.textContent!==autoText)autoNote.textContent=autoText;
  for(const {b,kind} of controls){
    if(kind==='hidauto'){
      b.disabled=!!autoBlock;b.title=autoBlock;
    }else{
      b.disabled=!!update?.busy||!idle||(kind==='stock'&&(!s?.canWrite||!s?.relay?.stock||(isWorker&&(s.paused!==true||s.gate!==false||s.storage!==true||!Number.isInteger(s.observedStock)))))||(kind==='pause'&&!s?.relay?.pause)||(kind==='done'&&!s?.relay?.done)||(kind==='sequence'&&!s?.deviceEventsAvailable);
    }
  }
  const r=update?.result;
  notice.textContent=r?[clock(r.at),r.text,r.note].filter(Boolean).join(' · '):online?'HTTPの受付とESP応答をここに表示します。':s?.reason||'実機データ待ち';
  const renderRows=(el,entries,empty)=>{
   const rows=entries.map(x=>clock(x.time)+' '+(x.name||'記録')+(x.detail?' · '+x.detail:''));
   if(!rows.length)rows.push(empty);
   if(rows.join('\n')!==el.dataset.rows){el.replaceChildren(...rows.map(v=>node('li',{},v)));el.dataset.rows=rows.join('\n');}
  };
  renderRows(log,isWorker?s?.events||[]:[],isWorker?'Cloudflareの操作記録なし。':'LAN版ではCloudflareを経由しません。');
  renderRows(deviceLog,s?.deviceEvents||[],s?.deviceEventsAvailable?'取得可能なESPのイベントなし。':'端末履歴の中継が未対応、または取得できません。');
  if(r&&transactions[0]?.time!==r.at){transactions.unshift({time:r.at,name:r.text,detail:r.note});transactions.splice(50);}
  renderRows(sessionLog,transactions,'この画面での操作なし。');
  const short=document.getElementById('fleet-inventory-values');
  if(short)short.textContent='M-01 実機（1レーン） · '+text+(online&&s.stock!==null?' · 管理在庫 '+s.stock+'個':'');
}
window.__fleetLive={
  subscribe(fn){listeners.add(fn);fn(update?.state||null);tell('get');return()=>listeners.delete(fn);},
  open
};
window.addEventListener('message',e=>{
  if(e.source!==window.parent||e.data?.type!==TOPIC)return;
  if(e.data.kind==='webhook'&&notice){notice.textContent=e.data.active?'Webhook有効':'Webhook停止中';return;}
  if(e.data.kind!=='state')return;
  update=e.data;
  render();
  for(const fn of listeners)try{fn(update.state);}catch{}
});
function init(){
  mount();
  const shortcut=document.getElementById('fleet-inventory-open');
  if(shortcut)shortcut.addEventListener('click',open);
  render();tell('get');window.dispatchEvent(new Event('fleet-live-ready'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
})();
