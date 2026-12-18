export default `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>連屏配信と登録</title>
<style>body{margin:24px auto;max-width:52rem;padding:0 16px;font:16px/1.6 system-ui,sans-serif;background:#101c2c;color:#eef4ff}a{color:#b3dbff}section{padding:18px;margin:18px 0;border:1px solid #6b8fb2;border-radius:12px}label{display:block;margin:.5rem 0}input,button,textarea{font:inherit;max-width:100%}textarea{width:99%;min-height:8rem}pre{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}img{width:250px;max-width:100%;height:auto}[hidden]{display:none}</style>
<a href="/fleet">実機一覧に戻る</a><h1>連屏配信と登録</h1><p>既設1号機の決済・排出・起動設定は扱いません。</p>
<section><h2>筐体アプリのQRを登録</h2><p>筐体の「連屏の機体登録」で表示したQRを読み取ります。読み取り後に機体IDを確認して承認してください。</p><button id="scan">カメラで読む</button> <button id="stopScan" hidden>カメラを停止</button><video id="pairVideo" playsinline muted hidden style="max-width:100%;max-height:14rem"></video><label>スマホのカメラで撮影 <input id="qrCamera" type="file" accept="image/*" capture="environment"></label><label>保存済みQR画像から読む <input id="qrFile" type="file" accept="image/*"></label><label>機体ID <input id="cabinet" placeholder="M-22" maxlength="6"></label><label>筐体に表示された登録コード <input id="pair" maxlength="32" autocomplete="off" spellcheck="false"></label><button id="provision">この筐体を承認</button><p id="qstate" aria-live="polite"></p></section>
<section><h2>共通MP4の配信</h2><label>MP4（上限64 MiB、H.264推奨） <input type="file" id="file" accept="video/mp4,.mp4"></label><button id="upload">アップロード</button><label>動画のSHA-256 <input id="hash" maxlength="64" size="38"></label><label>ループ時間（ミリ秒） <input id="duration" type="number" value="3000" min="1000" max="3600000"></label><label>開始までの秒数 <input id="lead" type="number" value="60" min="20" max="3600"></label><label>配置（左上を列0・行0として記入）<textarea id="layout">[
 {"id":"M-22","cols":2,"rows":1,"col":0,"row":0},
 {"id":"M-23","cols":2,"rows":1,"col":1,"row":0}
]</textarea></label><button id="publish">配置と開始時刻を配信</button><button id="refresh">状態を再取得</button><p id="state" aria-live="polite"></p><pre id="plan"></pre></section>
<section><h2>取引演出（連屏の待機動画とは別）</h2><p>筐体の決済・排出制御は変えず、対応アプリの表示素材だけ登録します。</p><label>演出種別 <select id="kind"><option value="paymentApproved">決済完了（筐体通知）</option><option value="dispensing">排出中</option></select></label><label>対象機体ID（カンマ区切り） <input id="effectCabinets" placeholder="M-22,M-23"></label><label>演出時間（ミリ秒） <input id="effectDuration" type="number" value="3000"></label><p>素材は上でアップロードしたSHA-256を使います。</p><button id="applyEffect">この演出を配信</button><button id="clearEffect">この演出を解除</button><p id="effectState" aria-live="polite"></p><pre id="effects"></pre></section>
<script src="/signage/qr-reader.js"></script><script>
const f=id=>document.getElementById(id);let revision,effects,stream,scanGeneration=0;
const stage='/api/v2/signage';
async function api(path,options){const r=await fetch(stage+path,{cache:'no-store',...options});const b=await r.json();if(!r.ok)throw Error(b.error||r.status);return b}
const post=b=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
async function safely(button,status,fn){button.disabled=true;status.textContent='処理中…';try{await fn()}catch(e){status.textContent='エラー: '+e.message}finally{button.disabled=false}}
async function refresh(){const b=await api('');revision=b.plan?.revision||0;f('plan').textContent=b.plan?JSON.stringify(b.plan,null,2):'未配信';f('state').textContent='リビジョン '+revision;effectView(b.effects)}
function acceptQr(raw){
 if(typeof raw!=='string'||raw.length>300)throw Error('このQRは筐体登録用ではありません');
 const u=new URL(raw),v=u.searchParams;
 if(u.protocol!=='gachafleet:'||u.hostname!=='pair'||u.pathname||u.hash||u.username||u.password||u.port||
    [...v.keys()].length!==3||v.get('host')!==location.hostname||
    !/^M-(?:0[2-9]|[1-9][0-9]{1,3})$/.test(v.get('cabinet')||'')||! /^[a-f0-9]{32}$/.test(v.get('code')||''))throw Error('この接続先の筐体登録用QRではありません');
 f('cabinet').value=v.get('cabinet');f('pair').value=v.get('code');
 f('qstate').textContent='読み取り完了。機体IDを確認して「この筐体を承認」を押してください。';
}
function stopScan(){scanGeneration++;for(const t of stream?.getTracks()||[])t.stop();stream=null;f('pairVideo').srcObject=null;f('pairVideo').hidden=f('stopScan').hidden=true}
function decodeImage(image,w,h){
 if(w<1||h<1||!window.jsQR)throw Error('QRを読み取れません。登録コードを手入力してください。');
 const c=document.createElement('canvas'),scale=Math.min(1,1024/Math.max(w,h));c.width=Math.max(1,Math.floor(w*scale));c.height=Math.max(1,Math.floor(h*scale));
 const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0,c.width,c.height);
 return window.jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data;
}
f('stopScan').onclick=stopScan;window.addEventListener('pagehide',stopScan);
async function readQrPhoto(event){
 stopScan();const input=event.currentTarget,file=input.files?.[0];input.value='';if(!file)return;
 const seq=scanGeneration;f('qstate').textContent='写真を読み取り中…';
 let img,url;
 try{
  if(file.size>24*1024*1024)throw Error('画像は24 MiB以下にしてください');
  if(typeof createImageBitmap==='function')try{img=await createImageBitmap(file)}catch{}
  if(!img){url=URL.createObjectURL(file);img=await new Promise((resolve,reject)=>{const node=new Image();node.onload=()=>resolve(node);node.onerror=()=>reject(Error('画像を開けません。別の写真か手入力を使ってください。'));node.src=url})}
  if(seq!==scanGeneration)return;
  acceptQr(decodeImage(img,img.naturalWidth||img.width,img.naturalHeight||img.height));
 }catch(e){if(seq===scanGeneration)f('qstate').textContent=e.message}
 finally{img?.close?.();if(url)URL.revokeObjectURL(url)}
}
f('qrCamera').onchange=f('qrFile').onchange=readQrPhoto;
f('scan').onclick=async()=>{stopScan();const seq=scanGeneration;const v=f('pairVideo');
 try{if(!window.jsQR||!navigator.mediaDevices?.getUserMedia)throw Error('カメラを使えません。画像または手入力を使ってください。');
 const got=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
 if(seq!==scanGeneration){got.getTracks().forEach(t=>t.stop());return;}
 stream=got;v.srcObject=got;v.hidden=f('stopScan').hidden=false;await v.play();
 function tick(){if(seq!==scanGeneration)return;try{const raw=v.videoWidth&&decodeImage(v,v.videoWidth,v.videoHeight);if(raw){acceptQr(raw);stopScan();return}}catch(e){f('qstate').textContent=e.message;stopScan();return;}setTimeout(tick,175)}tick();
 }catch(e){if(seq===scanGeneration){stopScan();f('qstate').textContent=e.message}}
};
f('provision').onclick=()=>safely(f('provision'),f('qstate'),async()=>{
 const cabinet=f('cabinet').value.trim(),pair=f('pair').value.trim().toLowerCase();
 if(!/^M-(?:0[2-9]|[1-9][0-9]{1,3})$/.test(cabinet)||! /^[a-f0-9]{32}$/.test(pair))throw Error('機体IDと登録コードを確認してください。');
 await api('/pair',post({cabinet,pair}));f('pair').value='';
 f('qstate').textContent=cabinet+' を承認しました。筐体アプリで「FleetConsoleでの承認を確認」を押してください。';
});
f('upload').onclick=()=>safely(f('upload'),f('state'),async()=>{const file=f('file').files[0];if(!file)throw Error('MP4を選択してください');if(file.size>64*1024*1024)throw Error('上限は64 MiBです');const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());const hash=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');const a=await api('/upload',{method:'POST',headers:{'Content-Type':'video/mp4','X-Wall-SHA256':hash},body:file});f('hash').value=a.sha256;f('state').textContent='保存済み '+a.bytes+' バイト'});
f('publish').onclick=()=>safely(f('publish'),f('state'),async()=>{if(revision===undefined)throw Error('状態を再取得してください');const b=await api('',post({sha256:f('hash').value,epochMs:Date.now()+Number(f('lead').value)*1000,durationMs:Number(f('duration').value),members:JSON.parse(f('layout').value),expectedRevision:revision}));revision=b.plan.revision;f('plan').textContent=JSON.stringify(b.plan,null,2);f('state').textContent='リビジョン '+revision+' を配信しました'});
function effectView(x){effects=x||{};f('effects').textContent=JSON.stringify(effects,null,2)}
async function setEffect(clear){if(!effects)throw Error('状態を再取得してください');const kind=f('kind').value;const request={kind,expectedRevision:effects[kind]?.revision||0,sha256:clear?null:f('hash').value};if(!clear){request.members=f('effectCabinets').value.split(',').map(x=>x.trim()).filter(Boolean);request.durationMs=Number(f('effectDuration').value)}const b=await api('/effects',post(request));effectView(b.effects);f('effectState').textContent=clear?'解除しました':'配信しました'}
f('applyEffect').onclick=()=>safely(f('applyEffect'),f('effectState'),()=>setEffect(false));
f('clearEffect').onclick=()=>safely(f('clearEffect'),f('effectState'),()=>setEffect(true));
f('refresh').onclick=()=>safely(f('refresh'),f('state'),refresh);
f('refresh').click();
</script></html>`;
