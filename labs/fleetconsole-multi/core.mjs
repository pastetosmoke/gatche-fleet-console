import {createHash,randomBytes} from 'node:crypto';
const digest=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(18).toString('base64url');
const LAB_DEVICE_COUNT=24;
const allowed=new Map(Array.from({length:LAB_DEVICE_COUNT},(_,i)=>{
 const seq=i+1, code='LAB-ETV-'+String(seq).padStart(2,'0');
 return [code,{stock:i===0?2:i===1?6:1+((seq*3)%9),capacity:10,led:String(seq).padStart(4,'0')}];
}));
export class Fault extends Error {constructor(status,code){super(code);this.status=status;this.code=code}}
export const fail=(s,c)=>{throw new Fault(s,c)};
const validText=s=>typeof s==='string'&&s.trim().length>=1&&s.trim().length<=48&&!/[\u0000-\u001f]/.test(s);
const validShort=s=>typeof s==='string'&&/^[A-Z0-9-]{8,40}$/.test(s);
const validRole=(r,...roles)=>{if(!roles.includes(r))fail(403,'permission')};
const allowedKinds=['stock_set','stock_add','pause','resume','screen'];
const open=o=>['pending','unknown'].includes(o.status);
const mutate=o=>o.kind!=='screen';
export const freshAt=(m,now)=>!!m.lastSeen&&now-m.lastSeen<90000;
export class Fleet{
 constructor(state={machines:{},enroll:{},ops:{},events:[]},now=Date.now,{resetConnectivity=true}={}){this.state=state;this.now=now;state.mock??={};for(const m of Object.values(state.machines)){if(resetConnectivity)m.lastSeen=null;if(m.rev>0)state.mock[m.id]??={stock:m.stock,rev:m.rev,paused:m.paused,gateClosed:m.gateClosed,led:m.led}}}
 event(type,id,extra={}){const s=this.state;s.events.unshift({type,id,at:this.now(),...extra});s.events=s.events.slice(0,160)}
 expire(){const now=this.now();const s=this.state;for(const o of Object.values(s.ops)){if(o.status==='pending'&&o.expires<=now){o.status=mutate(o)?'unknown':'expired';this.event(o.status,o.machine,{kind:o.kind});}}for(const [k,e] of Object.entries(s.enroll)){if(e.expires+600000<now)delete s.enroll[k]}}
 create(role,{store,name}){
  validRole(role,'admin');if(!validText(store)||!validText(name))fail(422,'required_fields');
  if(Object.keys(this.state.enroll).length>=40)fail(429,'too_many_codes');
  const qr=token();let code;do{code=randomBytes(5).toString('hex').toUpperCase()}while(Object.values(this.state.enroll).some(e=>e.manual===digest(code)));
  const id=digest(qr),expires=this.now()+300000;this.state.enroll[id]={manual:digest(code),expires,name:name.trim(),store:store.trim(),tries:0};return {token:qr,code,expires};
 }
 claim(role,{token:qr,manual,deviceCode}){
  validRole(role,'admin');if(!allowed.has(deviceCode))fail(422,'unknown_demo_device');
  const s=this.state;if(Object.values(s.machines).some(m=>m.device===deviceCode))fail(409,'device_already_registered');
  if(Object.keys(s.machines).length>=allowed.size)fail(409,'demo_limit');
  let e;
  if(typeof qr==='string'&&/^[A-Za-z0-9_-]{24}$/.test(qr))e=s.enroll[digest(qr)];
  else if(validShort(manual))e=Object.values(s.enroll).find(c=>c.manual===digest(manual));
  if(!e||e.used||e.expires<=this.now())fail(409,'code_unavailable');
  e.used=true;const id='DEMO-'+String(Object.keys(s.machines).length+1).padStart(2,'0');
  s.machines[id]={id,device:deviceCode,name:e.name,store:e.store,lastSeen:null,rev:0,capacity:10,stock:null,paused:null,gateClosed:null,led:null,screen:null};
  this.event('registered',id);return {id};
 }
 lookup(id){const m=this.state.machines[id];if(!Object.hasOwn(this.state.machines,id)||!m)fail(404,'unknown_machine');return m}
 heartbeat(role,id,{disconnect=false}={}){
  validRole(role,'admin');const m=this.lookup(id);if(typeof disconnect!=='boolean')fail(422,'bad_request');
  if(disconnect){m.lastSeen=null;this.event('offline',id);return this.machine(m)}
  if(m.rev===0){const f=allowed.get(m.device);const d={...f,paused:true,gateClosed:true,rev:1};this.state.mock[id]=d;Object.assign(m,d);this.event('online',id)}
  this.observe(m,this.state.mock[id]);m.lastSeen=this.now();return this.machine(m);
 }
 request(role,id,b){
  validRole(role,'admin','operator');this.expire();const m=this.lookup(id);
  const {opId,kind,value,expectedRev}=b;
  if(typeof opId!=='string'||!/^[a-z0-9-]{16,80}$/i.test(opId)||!allowedKinds.includes(kind))fail(422,'bad_operation');
  const old=this.state.ops[opId], arg=value??null;
  if(old){if(old.machine!==id||old.kind!==kind||old.value!==arg||old.expectedRev!==expectedRev)fail(409,'operation_id_conflict');return this.publicOp(old);}
  if(!freshAt(m,this.now()))fail(409,'offline');
  if(expectedRev!==m.rev)fail(409,'stale_revision');
  if(Object.values(this.state.ops).some(o=>o.machine===id&&open(o)))fail(409,'pending_operation');
  if(kind.startsWith('stock_')){
   if(!m.paused||!m.gateClosed)fail(409,'stop_reception_first');
   if(!Number.isInteger(value)||value<0||(kind==='stock_add'&&value===0)|| (kind==='stock_set'?value:m.stock+value)>m.capacity)fail(422,'invalid_stock');
  } else if(arg!==null)fail(422,'bad_operation');
  const keys=Object.keys(this.state.ops);if(keys.length>=500)fail(429,'operation_log_full');
  const o={machine:id,opId,kind,value:arg,expectedRev,status:'pending',expires:this.now()+25000};
  this.state.ops[opId]=o;this.event('pending',id,{kind});return o;
 }
 observe(m,d){
  if(d&&d.rev>=m.rev)for(const k of ['stock','rev','paused','gateClosed','led'])m[k]=d[k];
 }
 findOp(id,opId){
  const o=Object.hasOwn(this.state.ops,opId)?this.state.ops[opId]:null;
  if(!o||o.machine!==id)fail(404,'unknown_operation');return o;
 }
 ack(role,id,opId,{lose=false}={}){
  validRole(role,'admin');this.expire();const m=this.lookup(id),o=this.findOp(id,opId),d=this.state.mock[id];
  if(!open(o))return this.publicOp(o);
  if(!d||!freshAt(m,this.now()))fail(409,'offline');
  if(o.status==='pending'&&!o.receipt){
   if(d.rev!==o.expectedRev||(o.kind.startsWith('stock_')&&(!d.paused||!d.gateClosed))){
    o.receipt={device:m.device,outcome:'rejected',rev:d.rev};
   }else{
    if(o.kind==='stock_set')d.stock=o.value;
    if(o.kind==='stock_add')d.stock+=o.value;
    if(o.kind==='pause'){d.paused=true;d.gateClosed=true}
    if(o.kind==='resume'){d.paused=false;d.gateClosed=false}
    if(mutate(o))d.rev++;
    o.receipt={device:m.device,outcome:'confirmed',rev:d.rev,stock:d.stock,paused:d.paused,gateClosed:d.gateClosed,led:d.led,at:this.now()};
   }
  }
  if(lose)return this.publicOp(o);
  // Lab only: this simulator owns the durable device journal and cannot execute
  // an expired command. Absence after expiry is NOT safe evidence on real devices.
  const receipt=o.receipt;
  if(receipt&&receipt.device!==m.device)fail(409,'device_mismatch');
  o.status=receipt?.outcome??'not_applied';
  if(o.status==='confirmed'){
   if(o.kind==='screen'){
    if(this.now()-receipt.at<30000)m.screen={led:receipt.led,stock:receipt.stock,at:receipt.at};
   }else this.observe(m,receipt);
   o.applied={rev:receipt.rev,stock:o.kind==='screen'?null:receipt.stock,paused:o.kind==='screen'?null:receipt.paused};
  }
  this.observe(m,d);m.lastSeen=this.now();this.event(o.status,id,{kind:o.kind});return this.publicOp(o);
 }
 mockDispense(role,id){
  validRole(role,'admin');const m=this.lookup(id),d=this.state.mock[id];
  if(!d||!freshAt(m,this.now()))fail(409,'offline');
  if(d.stock<1)fail(409,'no_stock');
  d.stock--;d.rev++;this.observe(m,d);m.lastSeen=this.now();this.event('mock_dispense',id);return this.machine(m);
 }
 publicOp({receipt,...o}){return o}
 machine(m){let view=m.lastSeen?(freshAt(m,this.now())?'online':'offline'):(m.rev?'offline':'waiting'); const screen=m.screen&&this.now()-m.screen.at<30000?m.screen:null;
  const uncertain=Object.values(this.state.ops).some(o=>o.machine===m.id&&o.status==='unknown');
  return {...m,screen:view==='online'&&!uncertain?screen:null,view,uncertain,a007:null,lastStock:m.stock,stock:view==='online'?m.stock:null,led:view==='online'?m.led:null};
 }
 list(role){const s=this.state;const machines=Object.values(s.machines);const taken=new Set(machines.map(m=>m.device));return {...(role==='admin'?{enrollment:{limit:allowed.size,availableDevices:[...allowed.keys()].filter(code=>!taken.has(code))}}:{}),machines:Object.values(s.machines).map(m=>this.machine(m)),operations:Object.values(s.ops).reverse().sort((a,b)=>Number(open(b))-Number(open(a))).slice(0,50).map(o=>this.publicOp(o)),events:s.events.slice(0,50),lab:true}}
}
