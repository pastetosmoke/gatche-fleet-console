export default `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FleetConsole 実機一覧</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#d7eef7;color:#292044;font:16px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:20px}a{color:inherit}h1{margin:.2em 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(275px,100%),1fr));gap:14px}article{background:#fffaf0;border:2px solid #292044;box-shadow:0 4px #292044;border-radius:16px;padding:14px;overflow-wrap:anywhere}h2{margin:.2em 0;font-size:1.15rem}.status{font-weight:700}.metric{font-size:1.35rem}.top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}label{display:flex;align-items:center;gap:8px}select,button{font:inherit;max-width:65vw}p{margin:.3em 0 .9em}
</style>
<main><a href="/console">従来の1号機コンソール</a><div class="top"><h1>FleetConsole 実機一覧</h1><label>店舗<select id="store"><option value="">すべて</option></select></label></div><p>閲覧専用。台数を増やしても別機体の状態・在庫は混ぜません。</p><p id="notice" role="status">読み取り中</p><div id="cards" class="grid"></div></main>
<script>
const by=id=>document.getElementById(id);
const add=(node,tag,value,cl)=>{const e=document.createElement(tag);e.textContent=value;if(cl)e.className=cl;node.append(e);return e};
let machines=[],busy=false,unavailable=false;
function draw(){
 const store=by('store'), saved=store.value;
 const stores=[...new Set(machines.map(x=>x.store))];
 if(JSON.stringify(stores)!==store.dataset.stores){
  store.replaceChildren(new Option('すべて',''),...stores.map(x=>new Option(x,x)));
  store.value=stores.includes(saved)?saved:'';store.dataset.stores=JSON.stringify(stores);
 }
 const visible=machines.filter(x=>!store.value||x.store===store.value);
 if(!unavailable)by('notice').textContent='表示 '+visible.length+' / '+machines.length+'台';
 by('cards').replaceChildren();
 for(const m of visible){
  const c=document.createElement('article');
  add(c,'small',m.store+' ／ '+m.id);add(c,'h2',m.name);
  const fresh=!unavailable&&m.state==='online';
  add(c,'p',unavailable?'状態未更新':({waiting:'接続待ち',online:'接続中',offline:'通信なし',stale:'新しいESP状態を待っています',unavailable:'状態を取得できません'}[m.state]||'状態未確認'),'status');
  add(c,'p','在庫 '+(fresh&&Number.isInteger(m.stock)?m.stock:'—')+' ｜ LED '+(fresh&&m.ram?m.ram:'—'),'metric');
  by('cards').append(c);
 }
}
async function refresh(){
 if(busy)return;busy=true;
 try{
  const r=await fetch('/api/v2/fleet',{cache:'no-store',signal:AbortSignal.timeout(4500)});
  if(r.status===401){machines=[];throw Error('管理画面からログインし直してください。')}
  if(!r.ok)throw Error('状態を取得できません。');
  const d=await r.json();if(!Array.isArray(d.machines))throw Error('状態を取得できません。');
  machines=d.machines;unavailable=false;
 }catch(e){unavailable=true;by('notice').textContent=e.message||'状態を取得できません。';}
 finally{busy=false;draw();}
}
by('store').onchange=draw;
refresh();setInterval(()=>{if(!document.hidden)refresh()},8000);
</script></html>`;
