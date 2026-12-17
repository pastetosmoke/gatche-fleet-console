import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createFleetLab} from './server.mjs';
import worker from './preview/worker.mjs';

const password='test-admin-1234';
const mode=process.env.FLEET_BROWSER_MODE??'local';
const deadline=new Date(Date.now()+30*86400000).toISOString().replace(/\.\d{3}Z$/,'Z');
const type={html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
let env={PUBLIC_UNTIL:deadline,ASSETS:{async fetch(r){
 const u=new URL(r.url), name=u.pathname==='/'?'index.html':u.pathname.slice(1);
 return new Response(await readFile(join('preview-dist',name)),{headers:{'Content-Type':type[name.split('.').at(-1)]}});
}}};
const server=mode==='local'?createFleetLab({password}).server:createServer(async(req,res)=>{
 try{
  const r=await worker.fetch(new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method}),env);
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.statusCode=500;res.end();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.LOCAL_TEST_EDGE??'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1280,height:950}});
 const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
 await page.goto(url+'/console');
 await page.locator('#loginPanel').waitFor();
 if(mode==='local')await page.locator('[name=password]').fill(password);
 await page.locator('#login button').click();
 await page.locator('#workspace').waitFor();
 const counts = async count=>{await page.waitForFunction(n=>document.querySelectorAll('#cards [data-id]').length===n,count);};
 for(let i=1;i<=6;i++){
  await page.locator('#issue [name=store]').fill(i%2?'駅前':'港モール');
  await page.locator('#issue [name=name]').fill('ガチャ'+i);
  const issued=mode==='local'?page.waitForResponse(r=>r.url().endsWith('/api/enrollment')):null;
  const shown=page.waitForFunction(prev=>document.querySelector('#manualCode').textContent!==prev,await page.locator('#manualCode').textContent());
  await page.locator('#issue button').click();
  if(issued)await issued;
  await shown;
  const code=await page.locator('#manualCode').textContent();
  const dev='LAB-ETV-0'+i;
  if(i%2===1){
   await page.locator('#localClaim').click();
   await page.locator('#decoded').getByText(/読み取りました/).waitFor();
  }else await page.locator('#claim [name=manual]').fill(code);
  await page.locator('#claim [name=deviceCode]').selectOption(dev);
  await page.locator('#claim button.primary').click();
  await counts(i);
  assert.equal(await page.locator('#claim [name=deviceCode] option').filter({hasText:dev}).count(),0);
  if(i===4||i===6)assert.match(await page.locator('#summary').textContent(),new RegExp('表示 '+i+' / '+i+'台'));
  if(i%2===1){await page.locator('#web').click();await counts(i);}
 }
 const sixth=page.locator('[data-id="DEMO-06"]');
 await sixth.locator('[data-act=heartbeat]').click();await sixth.getByText('接続中',{exact:true}).waitFor();
 await sixth.locator('[data-number]').fill('3');
 await sixth.locator('[data-act=stock_set]').click();await sixth.locator('[data-act=ack]').click();
 await page.waitForFunction(()=>document.querySelector('[data-id="DEMO-06"] .stock').textContent==='3');
 assert.equal(await page.locator('[data-id="DEMO-05"] .stock').textContent(),'—');
 await page.locator('#app').click();await counts(6);
 assert.equal(await sixth.locator('.stock').textContent(),'3');
 await page.locator('#filter').selectOption('駅前');await counts(3);
 assert.match(await page.locator('#summary').textContent(),/表示 3 \/ 6台/);
 await page.setViewportSize({width:390,height:844});
 await page.locator('#filter').selectOption('');await counts(6);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(pageErrors,[]);
 if(mode==='preview'){
  const second=await browser.newPage();await second.goto(url+'/console');
  await second.locator('#login button').click();await second.locator('#cards').getByText('機体が未登録です').waitFor();
  env.PUBLIC_UNTIL='2020-01-01T00:00:00Z';
  assert.equal((await fetch(url+'/console')).status,410);
  assert.equal((await fetch(url+'/app.js')).status,410);
  assert.equal((await fetch(url+'/preview-status')).status,410);
  await page.getByText('この検証版の公開は終了しました。').waitFor({timeout:9000});
 }
 console.log(mode+' browser PASS: register four and six (QR link and manual), store filter, sixth-only stock, mobile layout'+(mode==='preview'?', isolated browser and deadline':''));
} finally {await browser?.close();server.closeAllConnections();server.close();}
