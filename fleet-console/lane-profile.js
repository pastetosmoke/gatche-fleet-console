(() => {
'use strict';
const $=id=>document.getElementById(id);
const form=$('lane-profile-form'), name=$('lane-product-input'), cap=$('lane-capacity-input');
const status=$('lane-profile-status'), save=$('lane-profile-save'), reload=$('lane-profile-reload');
const title=$('lane-product-title'), denom=$('lane-capacity-readout'), fill=$('lane-glass-fill'), dash=$('lane-glass-unknown'), warning=$('lane-profile-hint');
let profile=null,last=null,serial=0,pending=null,blocked=false;
function controls(){
 const permit=!!profile&&!blocked&&!pending;
 save.disabled=!permit;name.disabled=!permit;cap.disabled=!permit;reload.disabled=!!pending;
}
function draw(){
 const name=profile?.productName, n=profile?.capacity;
 const stock=last?.status==='online'&&last.counted===true&&Number.isInteger(last.stock)&&last.stock>=0?last.stock:null;
 title.textContent=name||'商品名未設定';
 denom.textContent=n==null?'容量未設定':'/ '+n+' 個';
 const gauge=n!=null&&stock!=null;
 fill.hidden=!gauge;dash.hidden=gauge;
 fill.style.height=gauge?Math.min(100,stock/n*100)+'%':'0%';
 warning.textContent=n==null?'残量ゲージは容量が未設定のため表示しません。':
  stock==null?'最新のESP管理在庫が確認できるまで残量ゲージは表示しません。':
  stock>n?'ESP管理在庫が設定した容量を超えています。容量と現物を確認してください。':'';
}
function send(action,value){
 if(pending)return;
 const id=++serial;pending={id,action,timer:setTimeout(()=>{
  if(pending?.id!==id)return;
  pending=null;blocked=true;controls();
  status.textContent=action==='save'?'保存を確認できません。再送せず、設定を読み直してください。':'設定を取得できません。読み直してください。';
 },10000)};
 status.textContent=action==='save'?'保存中…':'読み込み中…';controls();
 window.parent.postMessage({type:'fleet-lane-profile-v1',id,action,value},'*');
}
window.addEventListener('message',e=>{
 const m=e.data;
 if(e.source!==window.parent||m?.type!=='fleet-lane-profile-result-v1'||m?.id!==pending?.id||!pending)return;
 const action=pending.action;clearTimeout(pending.timer);pending=null;
 const next=m.data?.profile;
 if(m.status===200&&m.data?.ok===true&&next&&Number.isSafeInteger(next.revision)&&next.revision>=0&&
  (next.productName===null||typeof next.productName==='string')&&
  (next.capacity===null||(Number.isSafeInteger(next.capacity)&&next.capacity>=1&&next.capacity<=9999))){
   blocked=false;profile=next;name.value=profile.productName??'';cap.value=profile.capacity??'';
   status.textContent=action==='save'?'商品名・容量を保存しました。実機設定は変更していません。':'現在の設定を読み込みました。';
   draw();
 }else{
   blocked=true;
   status.textContent=m.status===409?'別の画面で設定が変更されました。読み直してから設定してください。':
    (m.status===401||m.status===410)?'試験ページにログインし直してください。':
    action==='save'?'保存を確認できません。設定を読み直してください。':'設定を読み込めません。読み直してください。';
 }
 controls();
});
function saveSettings(){
 if(pending||blocked||!profile||!form.reportValidity())return;
 const value=cap.value===''?null:cap.valueAsNumber;
 if(value!==null&&(!Number.isInteger(value)||value<1||value>9999))return;
 send('save',{productName:name.value.trim()||null,capacity:value,expectedRevision:profile.revision});
}
// This view intentionally has no allow-forms permission. Use direct button and
// keyboard handlers rather than relying on the browser to dispatch a submit.
save.addEventListener('click',saveSettings);
form.addEventListener('submit',e=>e.preventDefault());
form.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.isComposing&&(e.target===name||e.target===cap)){e.preventDefault();saveSettings();}
});
reload.addEventListener('click',()=>{
 if(pending)return;
 const hasEdits=profile&&(name.value!==(profile.productName??'')||cap.value!==String(profile.capacity??''));
 if(hasEdits&&!window.confirm('未保存の入力を破棄して、最新の設定を読み直しますか？'))return;
 send('read');
});
function subscribe(){window.__fleetLive.subscribe(s=>{last=s;draw();});}
if(window.__fleetLive)subscribe();else window.addEventListener('fleet-live-ready',subscribe,{once:true});
send('read');
})();
