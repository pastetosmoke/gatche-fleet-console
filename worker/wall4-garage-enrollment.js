import legacy from './wall-admin-html.js';

// Keep the tested camera/photo reader and same-origin QR parser.
const read = (start, end) => {
  const a=legacy.indexOf(start), b=legacy.indexOf(end,a+start.length);
  if(a<0||b<0)throw Error('QR registration UI fragment missing');
  return legacy.slice(a,b);
};
const controls=read('<section><h2>筐体アプリのQRを登録', '<section><h2>共通MP4の配信')
  .replace('<section>', '<section id="garageQrControls" hidden>')
  .replace('placeholder="M-22"','readonly')
  .replace('id="pair" maxlength','id="pair" type="password" maxlength')
  .replace('この筐体を承認','この筐体を承認（追加のみ）');
const scanner=read('function acceptQr(raw){',"f('provision').onclick")
  .replace("v.get('host')!==location.hostname", "v.get('host')!==location.hostname||v.get('cabinet')!==slot");
const client="\nconst f=id=>document.getElementById(id);\nlet slot='',stream,scanGeneration=0;\nconst panel=f('garageQr'), status=f('garageQrStatus'), controls=f('garageQrControls');\npanel.addEventListener('toggle',()=>{if(!panel.open){stopScan();f('pair').value='';}});\nasync function refreshQr(){\n try{\n  const r=await fetch('/api/garage/enrollment',{cache:'no-store'});\n  if(!r.ok)throw Error('status');\n  const d=await r.json();\n  slot=d.cabinet||'';\n  f('cabinet').value=slot;\n  controls.hidden=!d.enabled||d.registered;\n  if(controls.hidden){stopScan();f('pair').value='';}\n  status.textContent=!d.enabled?'現在は新規登録枠がありません。既設4台は変更できません。':\n      d.registered?slot+' は登録済み（既存の4面ウォールには未割り当て）':\n      d.pending?slot+' は筐体アプリでの登録確認待ち':slot+' は新規登録用の空き枠です';\n }catch{\n  controls.hidden=true;\n  status.textContent='登録枠を確認できません。状態を更新してください。';\n }\n}\nf('garageQrRefresh').onclick=refreshQr;\nrefreshQr();\nf('provision').onclick=async()=>{\n const button=f('provision'), out=f('qstate'), pair=f('pair').value.trim().toLowerCase();\n if(!slot||controls.hidden||!/^[a-f0-9]{32}$/.test(pair)){out.textContent='登録コードを確認してください。';return;}\n button.disabled=true;\n try{\n  const r=await fetch('/api/v2/signage/pair',{method:'POST',headers:{'Content-Type':'application/json'},\n     body:JSON.stringify({cabinet:slot,pair})});\n  if(r.status===409){await refreshQr();out.textContent='すでに登録済みか、別の承認が進行中です。';return;}\n  if(r.status!==202)throw Error('approval');\n  f('pair').value='';\n  out.textContent='承認しました。筐体アプリで承認を確認し、ここで「登録状態を更新」を押してください。';\n  await refreshQr();\n }catch{out.textContent='承認を確認できません。登録状態を更新してください。';}\n finally{button.disabled=false;}\n};\n";
const panel='<style>.fc-wall-group{margin-top:10px}.fc-wall-group summary{font-weight:900;cursor:pointer}.fc-wall-group section{margin-top:6px}.fc-wall-group input{max-width:100%}</style><details id="garageQr" class="fc-wall-group"><summary>＋ 筐体QRで追加</summary><p id="garageQrStatus" role="status">登録枠を確認中…</p><button type="button" class="bt bt-sm" id="garageQrRefresh">登録状態を更新</button>';
export function garageEnrollment(html){
  const anchor='<button class="bt bt-y" sc-camel-on-click="{{save}}">保存する</button>';
  if(!html.includes(anchor))throw Error('Garage enrollment anchor missing');
  return html.replace(anchor,()=>anchor+panel+controls+'</details>')
    .replace('</body>',()=>'<script src="/signage/qr-reader.js"></script><script>'+
      '(()=>{let active;const mount=()=>{const p=document.getElementById("garageQr");'+
      'if(!p||p===active)return;active=p;'+client+scanner+
      '};new MutationObserver(mount).observe(document.body,{subtree:true,childList:true});mount();})();'+
      '</script></body>');
}
