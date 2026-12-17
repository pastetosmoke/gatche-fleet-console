import {chromium} from 'playwright-core';
import {createFleetLab} from './server.mjs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
let now=1800000000000;
const {server}=createFleetLab({password:'synthetic-ui-v02',now:()=>now});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.LOCAL_TEST_EDGE,headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 const c=await browser.newContext({viewport:{width:412,height:880},serviceWorkers:'block'});
 const post=async(path,data)=>(await c.request.post(base+path,{data,headers:{Origin:base}})).json();
 await post('/api/login',{password:'synthetic-ui-v02'});
 for(let i=1;i<=2;i++){
  const {code}=await post('/api/enrollment',{store:'Store '+i,name:'Cabinet '+i});
  await post('/api/enrollment/claim',{manual:code,deviceCode:'LAB-ETV-0'+i});
  await post('/api/fleet/DEMO-0'+i+'/heartbeat',{});
 }
 const p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'/inventory');
 const card=p.locator('[data-id="DEMO-01"]'),twin=p.locator('[data-id="DEMO-02"]');
 const add=card.locator('[data-act="stock_add"]');const input=card.locator('[data-number]');
 await card.waitFor();assert.equal(await card.locator('.stock').textContent(),'2');assert.equal(await twin.locator('.stock').textContent(),'6');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),412);
 await input.fill('1');await add.click();
 await card.locator('[data-act="lose"]').click();
 assert.equal(await card.locator('.stock').textContent(),'2');
 now+=26000;await p.reload();
 await card.getByText(/結果未確認/).first().waitFor();assert.equal(await add.isDisabled(),true);
 assert.equal(await twin.locator('.stock').textContent(),'6');
 await card.locator('[data-act="ack"]').click();
 await card.locator('.stock').filter({hasText:'3'}).waitFor();assert.equal(await add.isEnabled(),true);
 for(const path of ['/inventory','/console']){
  await p.goto(base+path);await input.fill('2');
  await p.route('**/api/fleet',route=>route.abort());
  await p.locator('#networkStatus').waitFor({state:'visible',timeout:13000});
  assert.equal(await card.getAttribute('data-view'),'stale');
  assert.equal(await add.isDisabled(),true);assert.equal(await input.inputValue(),'2');
  await p.unroute('**/api/fleet');
  await p.locator('#networkStatus').waitFor({state:'hidden',timeout:13000});
  assert.equal(await card.getAttribute('data-view'),'online');assert.equal(await add.isEnabled(),true);
  assert.equal(await input.inputValue(),'2');
 }
 assert.deepEqual(errors,[]);console.log('Edge PASS: pending -> unknown -> confirmed; isolation, 412px, both views stop/recover, input preserved.');
}finally{if(browser)await browser.close();server.closeAllConnections();server.close();}

