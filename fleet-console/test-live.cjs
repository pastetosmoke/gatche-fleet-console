const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path'),{randomBytes,randomUUID}=require('node:crypto');
const run=async(mode)=>{
  const listeners=new Map(),sent=[],requests=[],lan=mode==='lan',key=randomUUID();
  let fakeMs=1800000000000,led='A001',down=false,events=[],cap=false,hid=false,cached=0,mono=10000,targetMono=10000,seq=0;
  // Synthetic RFC 1918 address; this fixture never performs a network request.
  const octets=randomBytes(2);
  const lanHost='http://'+[10,...octets,42].join('.')+':8080';
  const docFrames=Object.fromEntries(['fleet-home','fleet-stock','fleet-mobile'].map(id=>[id,{contentWindow:{postMessage:m=>sent.push(structuredClone(m))},addEventListener(){}}]));
  const source=docFrames['fleet-home'].contentWindow;
  const callbacks=[];
  const FakeDate=class extends Date{static now(){return fakeMs;}};
  const flush=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
  const window={addEventListener:(k,f)=>listeners.set(k,f)};
  const inject=(extra,from=source)=>listeners.get('message')({data:extra,source:from});
  const make=(method,p,body)=>{
    requests.push({method,p,body});
    if(down)return {http:503,data:{error:'offline'}};
    if(p==='/status'){if(mono!==targetMono&&++cached>2)mono=targetMono;return {http:200,data:{link:'mock',statusAgeMs:20,hidAutoCapable:cap,status:{fw:'0.4',boot:3,mono,sale:'idle',credit:0,stock:2,sold:4,gate:true,hidAuto:hid,valid:15,ram:led}}};}
    if(p==='/display')return {http:200,data:lan?{text:led,valid:true}:{ram:led,valid:15}};
    if(p===(lan?'/events?limit=50':'/events?limit=30'))return {http:200,data:{events}};
    if(p==='/hidauto'){
      assert.ok(cap && led==='0001'); assert.equal(typeof body.enabled,'boolean');hid=body.enabled;
      const id='hid'+(++seq);cached=0;targetMono+=30;
      events=[{t:'res',id,cmd:'HIDAUTO',r:'USBへ送信',phone:fakeMs+1},...events];
      return {http:202,data:{ok:true,id}};
    }
    assert.equal(p,'/press');assert.deepEqual(JSON.parse(JSON.stringify(body)),{key:'back',ms:300});
    led='0001';
    events=[lan?{t:'res',cmd:'PRESS',r:'OK',phone:fakeMs+1}:{t:'res',id:'op1',cmd:'WEB100 back',r:'USBへ送信',phone:fakeMs+1}];
    return {http:lan?200:202,data:{ok:true,id:'op1'}};
  };
  window.parent={postMessage(m){
    const r=make(m.method,m.path,m.body);
    queueMicrotask(()=>inject({fleetTransport:'v1',type:'response',id:m.id,...r},window.parent));
  }};
  const context={window,document:{getElementById:id=>docFrames[id]},localStorage:{getItem:()=>JSON.stringify({host:lanHost,key}),setItem(){},removeItem(){}},Date:FakeDate,AbortSignal,
    fetch:async(url,opt)=>{assert.ok(lan);assert.ok(url.startsWith(lanHost+'/api/v1'));assert.equal(opt.headers['X-Api-Key'],key);const r=make(opt.method,url.split('/api/v1')[1],opt.body&&JSON.parse(opt.body));return {status:r.http,json:()=>Promise.resolve(r.data)};},
    setInterval:fn=>{callbacks.push(fn);return 1;},clearInterval(){},
    setTimeout:(f,ms)=>{if(ms<=1000){fakeMs+=ms;queueMicrotask(f);return 0;}return setTimeout(f,ms);},clearTimeout};
  const src=fs.readFileSync(path.join(__dirname,'parent.js'),'utf8').replace('__FLEET_MODE__',mode).replace('__FLEET_LAN_DEFAULT__','');
  vm.runInNewContext(src,context);
  await flush();
  assert.equal(sent.at(-1).state.led,'A001');assert.equal(sent.at(-1).state.stock,2);assert.ok(!JSON.stringify(sent).includes(key));
  inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'press',value:'back'}},{});
  await flush();assert.equal(requests.filter(x=>x.method==='POST').length,0);
  inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'press',value:'back'}});
  await flush();
  assert.equal(requests.filter(x=>x.method==='POST').length,1);
  assert.ok(sent.some(x=>x.result?.phase==='accepted'));
  assert.ok(sent.some(x=>x.result?.phase==='response'&&x.result.note.includes('A001 → 0001')));
  assert.ok(!JSON.stringify(sent).includes(key));
  if(!lan){
    inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'stock',value:3}});
    inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'hidauto',value:true}});
    await flush(); assert.equal(requests.filter(x=>x.method==='POST').length,1);
    assert.match(sent.at(-1).hidAutoBlock,/APK/);
    cap=true; led='A001'; callbacks[0](); await flush();
    assert.match(sent.at(-1).hidAutoBlock,/数字4桁/);
    inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'hidauto',value:true}});
    await flush(); assert.equal(requests.filter(x=>x.p==='/hidauto').length,0);
    led='0001';callbacks[0]();await flush();
    assert.equal(sent.at(-1).hidAutoBlock,'');
    for(const target of [true,false]){
      const i=sent.length, baseMono=mono;
      inject({type:'gacha-fleet-live-v1',kind:'command',operation:{kind:'hidauto',value:target}});
      await flush();
      const states=sent.slice(i);
      assert.ok(states.some(x=>x.result?.phase==='accepted'));
      assert.ok(states.some(x=>x.result?.phase==='response'&&x.state.mono===baseMono));
      assert.ok(states.some(x=>x.result?.phase==='verified'&&x.state.hidAuto===target&&x.state.mono===baseMono+30));
    }
    assert.deepEqual(requests.filter(x=>x.method==='POST'&&x.p==='/hidauto').map(x=>x.body.enabled),[true,false]);
    assert.equal(requests.some(x=>x.p==='/key'),false);
  }
  down=true;callbacks[0]();await flush();
  assert.equal(sent.at(-1).state.status,'offline');assert.equal(sent.at(-1).state.stock,null);assert.equal(sent.at(-1).state.sold,null);
  console.log('PASS',mode,'mock live state, trusted source only, one BACK, separate accepted/result, unexposed key, cleared stale stock');
};
(async()=>{await run('lan');await run('worker');})().catch(e=>{console.error(e);process.exitCode=1;});
