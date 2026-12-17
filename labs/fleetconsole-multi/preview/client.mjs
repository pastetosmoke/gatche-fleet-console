import QRCode from 'qrcode';
import {Fleet,Fault,fail} from '../core.mjs';

const storageKey='fleet-demo-v03-data';
const online=()=>fetch('/preview-status',{cache:'no-store',signal:AbortSignal.timeout(3000)});
let session=sessionStorage.getItem('fleet-demo-v03-open')==='yes';
const reply=(status,b)=>Response.json(b,{status});
window.fleetLabLocalFetch=async(path,init={})=>{
 if(typeof path!=='string'||!path.startsWith('/api/'))return fetch(path,init);
 const status=await online();
 if(!status.ok)return reply(status.status,{error:'preview_closed'});
 const post=init.method==='POST', b=init.body?JSON.parse(init.body):{};
 if(post&&path==='/api/login'){
  sessionStorage.setItem('fleet-demo-v03-open','yes');session=true;return reply(200,{role:'admin'});
 }
 if(!session)return reply(401,{error:'login_required'});
 if(post&&path==='/api/logout'){
  sessionStorage.removeItem('fleet-demo-v03-open');session=false;return reply(200,{ok:true});
 }
 if(!navigator.locks)throw Error('Web Locks unavailable');
 try{return await navigator.locks.request(storageKey,async()=>{
  const saved=localStorage.getItem(storageKey);
  const fleet=new Fleet(saved?JSON.parse(saved):undefined,Date.now,{resetConnectivity:false});
  const role='admin';
  const save=()=>localStorage.setItem(storageKey,JSON.stringify(fleet.state));
  fleet.expire();
  if(!post&&path==='/api/fleet'){save();return reply(200,{...fleet.list(role),role});}
  if(post&&path==='/api/enrollment'){
   const e=fleet.create(role,b);
   const link=location.origin+'/claim#t='+e.token;
   const png=await QRCode.toDataURL(link,{width:280,margin:3,errorCorrectionLevel:'M'});
   save();return reply(201,{link,png,code:e.code,expires:e.expires});
  }
  if(post&&path==='/api/enrollment/claim'){const r=fleet.claim(role,b);save();return reply(201,r);}
  const m=path.match(/^\/api\/fleet\/(DEMO-\d{2})\/(heartbeat|ops|ack|dispense)$/);
  if(post&&m){
   let r;
   if(m[2]==='heartbeat')r=fleet.heartbeat(role,m[1],b);
   if(m[2]==='ops')r=fleet.request(role,m[1],b);
   if(m[2]==='ack')r=fleet.ack(role,m[1],b.opId,{lose:b.lose});
   if(m[2]==='dispense')r=fleet.mockDispense(role,m[1]);
   save();return reply(m[2]==='ops'&&r.status==='pending'?202:200,r);
  }
  fail(404,'not_found');
 });}catch(e){return reply(e instanceof Fault?e.status:500,{error:e instanceof Fault?e.code:'internal_error'});}
};
