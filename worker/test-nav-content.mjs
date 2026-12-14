import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const raw=readFileSync(new URL('./dashboard-build/worker.js',import.meta.url),'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject {}");
const {default: worker}=await import('data:text/javascript;base64,'+Buffer.from(raw).toString('base64'));
const origin='https://test.example';
const cfg={VIEW_SECRET:'v'.repeat(40),REG_CODE:'r'.repeat(40),PILOT_EXPIRES:new Date(Date.now()+3600e3).toISOString()};
const headers=(m={})=>({Cookie:cookie,...m});
const ready={status:'online',reason:'fixture',stock:12,sold:17,valid:true,led:'A123',fw:'fixture',counted:true,hidAuto:false,lastAt:1800000000000,events:[{time:1800000000000,name:'fixture event'}]};
const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:'password='+cfg.VIEW_SECRET}),cfg);
assert.equal(login.status,303);
const cookie=login.headers.get('Set-Cookie').split(';')[0];
const pages={
 home:['ホーム','直近の操作記録'],
 inventory:['在庫・補充','M-01の管理在庫'],
 sales:['売上・取引履歴','取引ごとの明細'],
 reconciliation:['精算・突合','照合はまだできません'],
 devices:['機体台帳','登録機体：M-01'],
 media:['映像コンテンツ・配信','配信中の素材はありません'],
 upload:['映像の登録','映像ファイルはまだ登録できません'],
};
const unescapeHTML=s=>s.replace(/&quot;|&#x27;|&lt;|&gt;|&amp;/g,m=>({'&quot;':'"', '&#x27;':"'", '&lt;':'<','&gt;':'>','&amp;':'&'})[m]);
for(const [page,[h1,h2]] of Object.entries(pages)){
 for(const variant of page==='upload'?['']:['','?view=mobile']){
  const p='/console/'+page+variant;
  const shell=await worker.fetch(new Request(origin+p,{headers:headers()}),cfg);
  assert.equal(shell.status,200);
  const text=await shell.text();
  const framePath=text.match(/id="fleet-console-view"[^>]+src="([^"]+)"/)[1];
  assert.equal(framePath,'/console-view/'+page+variant);
  assert.ok(text.includes('href="'+p+'" aria-current="page"'));
  const privatePage=await worker.fetch(new Request(origin+framePath),cfg);
  assert.equal(privatePage.status,303);
  const authPage=await worker.fetch(new Request(origin+framePath,{headers:headers()}),cfg);
  assert.equal(authPage.status,200);
  const wrapper=await authPage.text();
  const inside=unescapeHTML(wrapper.match(/srcdoc="([^"]*)"/)[1]);
  assert.ok(inside.includes('<h1>'+h1+'</h1>'));
  assert.ok(inside.includes('>'+h2+'</h2>'),page);
  if(page!=='home')assert.ok(!inside.includes('直近の操作記録'));
  assert.doesNotMatch(inside,/\bM-(?!01)\d\d\b|<input[^>]+type="file"/);
  if(['reconciliation','media','upload'].includes(page)){
    assert.ok(!inside.includes('<script>')&&!wrapper.includes('<script>'),page);
    continue;
  }
  if(!['inventory','sales'].includes(page))continue;
  const holders=new Map([...inside.matchAll(/id="(fleet-one-[a-z-]+)"/g)].map(m=>[m[1],{textContent:''}]));
  let update;
  const d={getElementById:id=>holders.get(id)||null,body:{dataset:{page}}};
  runInNewContext([...inside.matchAll(/<script>([\s\S]+?)<\/script>/g)].at(-1)[1],{
    document:d,window:{__fleetLive:{subscribe:f=>update=f}},Intl,Number
  });
  update(ready);
  const mv=page==='sales'?'fleet-one-sold':'fleet-one-stock';
  assert.equal(holders.get(mv).textContent,page==='sales'?'17 件':'12 個');
  assert.equal(holders.has(page==='sales'?'fleet-one-stock':'fleet-one-sold'),false);
  update({...ready,status:'offline'});
  assert.equal(holders.get(mv).textContent,'—');
 }
}
assert.equal((await worker.fetch(new Request(origin+'/__fleet_pages/home.html',{headers:headers()}),cfg)).status,404);
console.log('PASS: embedded worker, 7 tabs / 13 mobile+desktop views, only relevant live values, offline clear, private routes, no cabinet implementation or writes in fixture.');
