import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const raw=readFileSync(new URL('./dashboard-build/worker.js',import.meta.url),'utf8')
 .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}");
const {default: worker}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const origin='https://test.example';
const cfg={VIEW_SECRET:crypto.randomUUID()+crypto.randomUUID(),REG_CODE:crypto.randomUUID()+crypto.randomUUID(),PILOT_EXPIRES:new Date(Date.now()+3600e3).toISOString()};
const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:'password='+cfg.VIEW_SECRET}),cfg);
assert.equal(login.status,303);
const headers={Cookie:login.headers.get('Set-Cookie').split(';')[0]};
const open=(p,auth=true)=>worker.fetch(new Request(origin+p,{headers:auth?headers:{}}),cfg);
const ready={status:'online',reason:'fixture',stock:12,sold:17,valid:true,led:'A123',fw:'fixture',counted:true,hidAuto:false,lastAt:1800000000000};
const pages={
 home:['ホーム','機体一覧'],
 inventory:['在庫・補充','管理在庫'],
 sales:['売上・取引履歴','取引履歴'],
 reconciliation:['精算・突合','突合結果'],
 devices:['機体台帳','M-01 接続・設定'],
 media:['映像コンテンツ・配信','コンテンツ'],
 upload:['映像の登録','切り抜き'],
};
const unescapeHTML=s=>s.replace(/&quot;|&#x27;|&lt;|&gt;|&amp;/g,m=>({'&quot;':'"', '&#x27;':"'", '&lt;':'<','&gt;':'>','&amp;':'&'})[m]);
for(const [page,[h1,h2]] of Object.entries(pages)){
 for(const variant of page==='upload'?['']:['','?view=mobile']){
  const p='/console/'+page+variant;
  const shell=await open(p);
  assert.equal(shell.status,200);
  const text=await shell.text();
  const framePath=text.match(/id="fleet-console-view"[^>]+src="([^"]+)"/)[1];
  assert.equal(framePath,'/console-view/'+page+variant);
  assert.ok(text.includes('href="'+p+'" aria-current="page"'));
  assert.equal((await open(framePath,false)).status,303);
  const authPage=await open(framePath);
  assert.equal(authPage.status,200);
  const wrapper=await authPage.text();
  const inside=unescapeHTML(wrapper.match(/srcdoc="([^"]*)"/)[1]);
  assert.match(inside,/Sim Game Edition/);
  assert.ok(inside.includes('>'+h1+'</h1>'),page);
  assert.ok(inside.includes('>'+h2+'</h2>'),page);
  if(page==='inventory'){
   assert.match(inside,/class="fl-stock-lane"/);
   assert.match(inside,/M-01 レーン1の管理在庫/);
   assert.match(inside,/容量未設定/);
   assert.match(inside,/補充を登録/);
   assert.match(inside,/商品名・容量を設定/);
   assert.match(inside,/id="lane-profile-save" type="button"/);
   assert.doesNotMatch(text,/sandbox="[^"]*\ballow-forms\b/);
   assert.doesNotMatch(authPage.headers.get('Content-Security-Policy')||'',/sandbox[^;]*\ballow-forms\b/);
   assert.match(text,/fleet-lane-profile-v1/);
   const bridge=[...text.matchAll(/<script>([\s\S]+?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function fleetLaneProfileBridge'));
   const dsc=[],mreplies=[],owner={postMessage:(v)=>mreplies.push(v)},handler={};
   runInNewContext(bridge,{document:{getElementById:()=>({contentWindow:owner})},window:{addEventListener:(t,f)=>handler[t]=f},AbortSignal,
    fetch:async(path,opt)=>{dsc.push([path,opt]);return {status:200,json:async()=>({ok:true})};}});
   const send=(source,origin,detail)=>handler.message({source,origin,data:{type:'fleet-lane-profile-v1',id:11,action:'save',value:{capacity:40,productName:'検証用',expectedRevision:0},...detail}});
   await send({},'null',{});
   await send(owner,'https://outside.invalid',{});
   assert.equal(dsc.length,0);
   await send(owner,'null',{value:{capacity:0,productName:'検証用',expectedRevision:0}});
   assert.equal(mreplies.at(-1).status,400);
   await send(owner,'null',{path:'/api/v1/stock'});
   assert.equal(dsc.length,1);
   assert.equal(dsc[0][0],'/api/v1/lane-profile');
   assert.deepEqual(JSON.parse(dsc[0][1].body),{capacity:40,productName:'検証用',expectedRevision:0});
   assert.equal(mreplies.at(-1).id,11);
   assert.equal(mreplies.at(-1).status,200);

  }else assert.match(inside,/class="pn fl-pilot-panel/);
  assert.match(inside,/data:font\/woff2;base64,/);
  assert.match(inside,/data-fleet-nav="devices"/);
  assert.doesNotMatch(inside,/__FLEET_FONT_|\bM-(?!01)\d\d\b|<input[^>]+type="file"/);
  if(['home','devices'].includes(page)){
   for(const cls of ['mu','mu-led','mu-knob','awn'])assert.ok(inside.includes('class="'+cls+'"'),cls);
   assert.match(inside,/data-live="led"/);
   if(page==='devices'){
    assert.match(inside,/data-machine="M-01"[\s\S]+data-fleet-screen="M-01"/);
    const relays=[];
    const browser={addEventListener:(e,f)=>relays.push(f),parent:{postMessage:m=>ms.push(m)}};
    const ms=[],cw={};
    const doc={getElementById:id=>id==='fleet-home'?{contentWindow:cw}:null};
    runInNewContext([...wrapper.matchAll(/<script>([\s\S]+?)<\/script>/g)][0][1],{window:browser,document:doc});
    for(const [source,origin,device] of [[{},'null','M-01'],[cw,'https://unsafe.invalid','M-01'],[cw,'null','M-02'],[cw,'null','M-01']])
     for(const fn of relays)fn({source,origin,data:{type:'fleet-screen-request-v1',device}});
    assert.deepEqual(JSON.parse(JSON.stringify(ms)),[{type:'fleet-screen-request-v1',device:'M-01'}]);
   }
   if(page==='home')assert.doesNotMatch(inside,/<h[1-6][^>]*>対応が必要です<\/h[1-6]>/);

  }
  if(['reconciliation','media','upload'].includes(page)){
    assert.ok(!inside.includes('gacha-fleet-live-v1')&&!wrapper.includes('fleetTransport'),page);
    continue;
  }
  if(!['home','inventory','sales','devices'].includes(page))continue;
  const holders=new Map([...inside.matchAll(/data-live="([a-z-]+)"/g)].map(m=>[m[1],[{textContent:''}]]));
  let update;
  const node=tag=>({tag,textContent:'',children:[],dataset:{},append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;}});
  const attention=page==='home'?node('div'):null;
  const d={querySelectorAll:s=>holders.get(s.match(/"([^"]+)"/)[1])||[],getElementById:id=>id==='pilot-attention'?attention:null,querySelector:()=>null,createElement:node};
  runInNewContext([...inside.matchAll(/<script>([\s\S]+?)<\/script>/g)].find(x=>x[1].includes('function renderAttention'))[1],{
    document:d,window:{__fleetLive:{subscribe:f=>update=f}},Intl,Number
  });
  update(ready);
  if(page==='home'){
   assert.equal(attention.children.length,1);
   assert.match(attention.children[0].textContent,/要対応項目はありません/);
   update({...ready,audit:true,sale:'failed'});
   assert.equal(attention.children[0].textContent,'対応が必要です');
   assert.match(attention.children[1].children[1].textContent,/排出判定/);
   assert.equal(attention.children[1].children[3].href,'/console/devices');
   assert.equal(attention.children[2].children[3].href,'/console/inventory');
   update({...ready,status:'offline'});
   assert.equal(attention.children.length,2);
   assert.match(attention.children[1].children[2].textContent,/USB接続/);
   update({...ready,stock:0});
   assert.match(attention.children[1].children[1].textContent,/0個/);
   update({...ready,status:'setup'});
   assert.match(attention.children[0].textContent,/応答を待っています/);
   continue;
  }
  const mv={sales:'sold',inventory:'stock',devices:'led'}[page];
  assert.equal(holders.get(mv)[0].textContent,{sales:'17 件',inventory:'12 個',devices:'A123'}[page]);
  if(page!=='devices')assert.equal(holders.has(page==='sales'?'stock':'sold'),false);
  update({...ready,status:'offline'});
  assert.equal(holders.get(mv)[0].textContent,page==='devices'?'————':'—');
 }
}
assert.equal((await open('/__fleet_pages/home.html')).status,404);
assert.equal((await open('/__fleet_pages/sim-fonts.json')).status,404);
console.log('PASS: embedded worker, 7 tabs / 13 desktop and mobile views, original art/dock and font data, relevant live readings, offline clears, private routes.');
