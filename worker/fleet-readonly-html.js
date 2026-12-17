export default `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FleetConsole 実機一覧</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#d7eef7;color:#292044;font:16px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:20px}a{color:inherit}h1{margin:.2em 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(275px,100%),1fr));gap:14px}article{background:#fffaf0;border:2px solid #292044;box-shadow:0 4px #292044;border-radius:16px;padding:14px;overflow-wrap:anywhere}h2{margin:.2em 0;font-size:1.15rem}.status{font-weight:700}.metric{font-size:1.35rem}.top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}label{display:flex;align-items:center;gap:8px}select,button{font:inherit;max-width:65vw}p{margin:.3em 0 .9em}
</style>
<main><a href="/console">従来の1号機コンソール</a>　<a href="/signage">連屏配信・QR登録</a><div class="top"><h1>FleetConsole 実機一覧</h1><label>店舗<select id="store"><option value="">すべて</option></select></label></div><p>閲覧専用。台数を増やしても別機体の状態・在庫は混ぜません。</p><p id="notice" role="status">読み取り中</p><div id="cards" class="grid"></div><nav class="top" aria-label="機体一覧のページ"><button id="prev" disabled>前へ</button><span id="pageInfo"></span><button id="next" disabled>次へ</button></nav></main>
<script>
const by=id=>document.getElementById(id);
const add=(node,tag,value,cl)=>{const e=document.createElement(tag);e.textContent=value;if(cl)e.className=cl;node.append(e);return e};
let machines=[],stores=[],page=1,pages=1,total=0,matched=0,loading=null,unavailable=false;
function draw(){
 const store=by('store'), saved=store.value;
 if(!unavailable&&JSON.stringify(stores)!==store.dataset.stores){
  store.replaceChildren(new Option('すべて',''),...stores.map(x=>new Option(x,x)));
  store.value=stores.includes(saved)?saved:'';store.dataset.stores=JSON.stringify(stores);
 }
 const visible=machines;
 if(!unavailable)by('notice').textContent='このページ '+visible.length+'台 ／ 対象 '+matched+'台 ／ 全 '+total+'台';
 by('pageInfo').textContent=page+' / '+pages+'ページ';
 by('prev').disabled=unavailable||page<=1;
 by('next').disabled=unavailable||page>=pages;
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
async function refresh(force=false){
 if(loading&&!force)return;
 if(loading)loading.abort();
 const request=new AbortController();
 loading=request;
 const query=new URLSearchParams({page:String(page),store:by('store').value});
 try{
  const r=await fetch('/api/v2/fleet?'+query,{cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(7000)])});
  if(request.signal.aborted)return;
  if(r.status===401){machines=[];throw Error('管理画面からログインし直してください。')}
  if(!r.ok)throw Error('状態を取得できません。');
  const d=await r.json();if(request.signal.aborted)return;
  if(!Array.isArray(d.machines)||!Array.isArray(d.stores))throw Error('状態を取得できません。');
  ({machines,stores,page,pages,total,matched}=d);unavailable=false;
 }catch(e){if(request.signal.aborted)return;unavailable=true;by('notice').textContent=e.message||'状態を取得できません。';}
 finally{if(loading===request){loading=null;draw();}}
}
function changePage(next){
 page=next;machines=[];unavailable=true;by('notice').textContent='読み取り中';draw();refresh(true);
}
by('store').onchange=()=>changePage(1);
by('prev').onclick=()=>changePage(page-1);
by('next').onclick=()=>changePage(page+1);
refresh();setInterval(()=>{if(!document.hidden)refresh()},8000);
</script></html>`;
