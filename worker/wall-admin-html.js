export default `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>連屏配信と登録</title>
<style>body{margin:24px auto;max-width:52rem;padding:0 16px;font:16px/1.6 system-ui,sans-serif;background:#101c2c;color:#eef4ff}a{color:#b3dbff}section{padding:18px;margin:18px 0;border:1px solid #6b8fb2;border-radius:12px}label{display:block;margin:.5rem 0}input,button,textarea{font:inherit;max-width:100%}textarea{width:99%;min-height:8rem}pre{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}img{width:250px;max-width:100%;height:auto}[hidden]{display:none}</style>
<a href="/fleet">実機一覧に戻る</a><h1>連屏配信と登録</h1><p>既設1号機の決済・排出・起動設定は扱いません。</p>
<section><h2>新規端末のQR登録</h2><label>管理設定済みの機体ID <input id="cabinet" placeholder="M-02" maxlength="6"></label><button id="provision">5分間有効なQRを発行</button><p id="qstate" aria-live="polite"></p><img id="qr" alt="機体登録用QR" hidden><p><a id="save" download="fleet-provisioning.png" hidden>QR画像を保存</a></p></section>
<section><h2>共通MP4の配信</h2><label>MP4（上限64 MiB、H.264推奨） <input type="file" id="file" accept="video/mp4,.mp4"></label><button id="upload">アップロード</button><label>動画のSHA-256 <input id="hash" maxlength="64" size="38"></label><label>ループ時間（ミリ秒） <input id="duration" type="number" value="3000" min="1000" max="3600000"></label><label>開始までの秒数 <input id="lead" type="number" value="60" min="20" max="3600"></label><label>配置（左上を列0・行0として記入）<textarea id="layout">[
 {"id":"M-02","cols":2,"rows":1,"col":0,"row":0},
 {"id":"M-03","cols":2,"rows":1,"col":1,"row":0}
]</textarea></label><button id="publish">配置と開始時刻を配信</button><button id="refresh">状態を再取得</button><p id="state" aria-live="polite"></p><pre id="plan"></pre></section>
<section><h2>取引演出（連屏の待機動画とは別）</h2><p>筐体の決済・排出制御は変えず、対応アプリの表示素材だけ登録します。</p><label>演出種別 <select id="kind"><option value="paymentApproved">決済完了（筐体通知）</option><option value="dispensing">排出中</option></select></label><label>対象機体ID（カンマ区切り） <input id="effectCabinets" placeholder="M-02,M-03"></label><label>演出時間（ミリ秒） <input id="effectDuration" type="number" value="3000"></label><p>素材は上でアップロードしたSHA-256を使います。</p><button id="applyEffect">この演出を配信</button><button id="clearEffect">この演出を解除</button><p id="effectState" aria-live="polite"></p><pre id="effects"></pre></section>
<script>
const f=id=>document.getElementById(id);let qrUrl,qrPngUrl,qrExpiry,revision,effects;
const stage='/api/v2/signage';
async function api(path,options){const r=await fetch(stage+path,{cache:'no-store',...options});const b=await r.json();if(!r.ok)throw Error(b.error||r.status);return b}
const post=b=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
function clearQr(){if(qrUrl)URL.revokeObjectURL(qrUrl);if(qrPngUrl)URL.revokeObjectURL(qrPngUrl);qrUrl=qrPngUrl=undefined;f('qr').removeAttribute('src');f('qr').hidden=true;f('save').removeAttribute('href');f('save').hidden=true; if(qrExpiry)clearTimeout(qrExpiry)}
async function safely(button,status,fn){button.disabled=true;status.textContent='処理中…';try{await fn()}catch(e){status.textContent='エラー: '+e.message}finally{button.disabled=false}}
async function refresh(){const b=await api('');revision=b.plan?.revision||0;f('plan').textContent=b.plan?JSON.stringify(b.plan,null,2):'未配信';f('state').textContent='リビジョン '+revision;effectView(b.effects)}
f('provision').onclick=()=>safely(f('provision'),f('qstate'),async()=>{
 clearQr();const q=await api('/provision',post({cabinet:f('cabinet').value.trim()}));
 const shape=q.qrSvg.match(/viewBox="0 0 ([0-9]+) ([0-9]+)"/),dim=Number(shape?.[1]);
 if(!Number.isInteger(dim)||dim<21||dim>200||dim!==Number(shape?.[2]))throw Error('QR画像が無効です');
 const pixels=dim*8;
 const svgText=q.qrSvg.replace('<svg ','<svg width="'+pixels+'" height="'+pixels+'" ');
 const svg=URL.createObjectURL(new Blob([svgText],{type:'image/svg+xml'}));qrUrl=svg;
 const source=new Image();source.src=svg;await source.decode();
 const canvas=document.createElement('canvas');canvas.width=canvas.height=dim*8;
 const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(source,0,0,canvas.width,canvas.height);
 const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!png||qrUrl!==svg)throw Error('QR画像を作成できません');
 qrPngUrl=URL.createObjectURL(png); f('qr').src=f('save').href=qrPngUrl;f('qr').hidden=f('save').hidden=false;
 f('qstate').textContent=q.cabinet+' のQRを発行。期限 '+new Date(q.expiresAt).toLocaleTimeString();
 qrExpiry=setTimeout(()=>{clearQr();f('qstate').textContent='QRは期限切れです。'},Math.max(0,q.expiresAt-Date.now()))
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
