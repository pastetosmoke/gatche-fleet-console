(() => {
'use strict';
const TOPIC='gacha-fleet-live-v1';
const VERSION='Fleet Console · LIVE / 1台';
const listeners=new Set();
let update=null, panel, host, key, count, notice, stats, log, current;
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
    if(kind==='hidauto'&&!window.confirm('実機のETV自動送信を '+(value?'ON':'OFF')+' にしますか？'))return;
    tell('command',{operation:{kind,value}});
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
  const rowLabels=['管理在庫','ESP累計販売','WEB100 LED','受付指示','販売状態','自動送信','FW / 起動番号','最終データ時刻'];
  for(let i=0;i<rowLabels.length;i++){
    const cell=node('div',{className:'fl-stat'+(i===2?' fl-led':'')});
    cell.append(node('small',{},rowLabels[i]),node('b',{id:'fl-stat-'+i},'—'));
    stats.append(cell);
  }
  statBox.append(stats,node('p',{className:'fl-sub'},'管理在庫はESPの値です。A007・実在庫・売上金額は推定しません。受付指示は物理ゲートの動作確認ではありません。'));
  wrap.append(statBox);
  const cfg=node('form',{className:'fl-block fl-form',id:'fleet-live-config'});
  host=node('input',{className:'fl-input',id:'fleet-lan-host',required:'',placeholder:'http://192.168.x.x:8080',inputmode:'url',autocomplete:'off',maxlength:'80'});
  key=node('input',{className:'fl-input',id:'fleet-lan-key',required:'',type:'password',autocomplete:'off',maxlength:'128',placeholder:'筐体のAPIキー'});
  const hlabel=node('label',{for:'fleet-lan-host'},'AndroidのLAN接続先'),klabel=node('label',{for:'fleet-lan-key'},'APIキー（このブラウザにだけ保存）');
  hlabel.append(host);klabel.append(key);
  const save=node('button',{className:'fl-button fl-action',type:'submit'},'保存して接続');
  cfg.append(hlabel,klabel,save,button('保存を消去',()=>{key.value='';tell('clear');}));
  cfg.addEventListener('submit',e=>{e.preventDefault();const secret=key.value;key.value='';tell('config',{host:host.value,key:secret});});
  wrap.append(cfg);
  const ops=node('div',{className:'fl-block'});
  ops.append(node('h3',{},'実機操作'));
  const keys=node('div',{className:'fl-actions'});
  keys.append(op('OK','press','ok','fleet-press-ok'),op('−','press','minus','fleet-press-minus'),op('＋','press','plus','fleet-press-plus'),op('BACK','press','back','fleet-press-back'),op('ETV 1','key','1','fleet-etv-1'),op('ETV 2','key','2','fleet-etv-2'),button('状態更新',()=>tell('refresh')));
  ops.append(keys);
  const lanOnly=node('div',{className:'fl-actions',id:'fleet-mutable-lan'});
  count=node('input',{className:'fl-input fl-count',id:'fleet-stock-value','aria-label':'新しいESP管理在庫',type:'number',min:'0',max:'9999',step:'1',placeholder:'個数'});
  const stock=button('管理在庫を確定',()=>{
    const n=count.valueAsNumber;
    if(!Number.isInteger(n)||n<0||n>9999){count.reportValidity();return;}
    if(!window.confirm('ESP管理在庫を '+n+' 個で確定しますか？ A007は変わりません。'))return;
    tell('command',{operation:{kind:'stock',value:n}});
  },'fl-button fl-action','fleet-stock-set');
  controls.push({b:stock,kind:'stock'});
  const autoOps=node('div',{className:'fl-actions'});
  autoOps.append(op('自動ON','hidauto',true,'fleet-auto-on'),op('自動OFF','hidauto',false,'fleet-auto-off'));
  lanOnly.append(count,stock);
  ops.append(autoOps);
  ops.append(lanOnly,node('p',{className:'fl-sub',id:'fleet-worker-note'},'Cloudflareでは対応APKが待機中のときだけ自動キーを変更できます。管理在庫の変更はLAN版で行います。'));
  notice=node('div',{className:'fl-status','aria-live':'polite',id:'fleet-command-result'},'HTTPの受付とESP応答をここに表示します。');
  ops.append(notice);
  wrap.append(ops);
  const recent=node('section',{className:'fl-block'});
  recent.append(node('h3',{},'直近の記録'));
  log=node('ul',{className:'fl-events',id:'fleet-recent-events'});
  recent.append(log);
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
    online?clock(s.lastAt):'—'];
  values.forEach((v,i)=>{if(stats.children[i].lastChild.textContent!==v)stats.children[i].lastChild.textContent=v;});
  if(update?.host!==previousHost){if(document.activeElement!==host)host.value=update?.host||'';previousHost=update?.host;}
  key.placeholder=update?.configured?'設定済み・変更時に入力':'筐体のAPIキー';
  const isWorker=update?.mode==='worker';
  panel.querySelector('#fleet-live-config').hidden=isWorker;
  panel.querySelector('#fleet-mutable-lan').hidden=isWorker;
  panel.querySelector('#fleet-worker-note').hidden=!isWorker;
  const idle=online&&s.sale==='idle'&&!s.pending&&(s.credit===0||s.credit===null);
  for(const {b,kind} of controls)b.disabled=!!update?.busy||!idle||
    (kind==='stock'&&(!s?.canWrite||isWorker))||
    (kind==='hidauto'&&(!s?.canWrite||!s?.hidAutoCapable||!s?.valid||!/^\d{4}$/.test(s.led||'')));
  const r=update?.result;
  notice.textContent=r?[clock(r.at),r.text,r.note].filter(Boolean).join(' · '):online?'HTTPの受付とESP応答をここに表示します。':s?.reason||'実機データ待ち';
  const rows=(s?.events||[]).map(x=>clock(x.time)+' '+(x.name||'記録')+(x.detail?' · '+x.detail:''));
  if(!rows.length)rows.push(s?.eventError?'履歴を取得できません。':'取得可能な直近の記録なし。');
  if(rows.join('\n')!==log.dataset.rows){
    log.replaceChildren(...rows.map(v=>node('li',{},v)));log.dataset.rows=rows.join('\n');
  }
  const short=document.getElementById('fleet-inventory-values');
  if(short)short.textContent='M-01 実機（1レーン） · '+text+(online&&s.stock!==null?' · 管理在庫 '+s.stock+'個':'');
}
window.__fleetLive={
  subscribe(fn){listeners.add(fn);fn(update?.state||null);tell('get');return()=>listeners.delete(fn);},
  open
};
window.addEventListener('message',e=>{
  if(e.source!==window.parent||e.data?.type!==TOPIC||e.data.kind!=='state')return;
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
