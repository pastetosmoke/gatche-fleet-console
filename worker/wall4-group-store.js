// Four fixed cabinet positions; group assets and assignment pointers share one transaction.
export const groupsPath="/internal/wall/groups", groupKey="wall-groups-v1", PLAN="wall-plan-v1";
export const cabinets=[{id:"M-33",col:0,row:0},{id:"M-34",col:1,row:0},{id:"M-32",col:0,row:1},{id:"M-31",col:1,row:1}];
export const blankGroups=()=>({layout:{revision:0,groups:[]},active:{},fallback:{},seq:0});
const idRE=/^g(?:[1-9]|1[0-2])$/, hashRE=/^[0-9a-f]{64}$/, CHUNK=1024*1024, MAX=25*CHUNK, KEEP=20000;
const sizeKey=sha=>"wall-group-meta:"+sha, chunkKey=(sha,i)=>"wall-group-blob:"+sha+":"+i;
const out=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const fail=(status,error)=>out(status,{ok:false,error});
const revisionOf=x=>Number.isSafeInteger(x)&&x>=0;
// Extra positions are initial suggestions only; explicit positions can be rearranged.
export function wallCabinets(env){
 const n=/^(?:[4-9]|1[0-2])$/.test(env?.WALL4_CAPACITY||"")?Number(env.WALL4_CAPACITY):4;
 return [...cabinets,...Array.from({length:n-4},(_,i)=>({id:"M-"+(35+i),col:Math.floor(i/2),row:2+i%2,additional:true}))];
}
export function makeTiles(ids,catalog=cabinets){
 if(!Array.isArray(ids)||!ids.length||ids.length>catalog.length||new Set(ids).size!==ids.length)return null;
 const found=catalog.filter(c=>ids.includes(c.id));
 if(found.length!==ids.length)return null;
 const left=Math.min(...found.map(c=>c.col)), top=Math.min(...found.map(c=>c.row));
 const cols=Math.max(...found.map(c=>c.col))-left+1, rows=Math.max(...found.map(c=>c.row))-top+1;
 if(cols*rows!==found.length)return null;
 return found.map(({id,col,row})=>({id,cols,rows,col:col-left,row:row-top}));
}
export function groupTiles(group,catalog=cabinets){
 const ids=group?.members;
 if(!Array.isArray(ids)||!ids.length||ids.length>catalog.length||new Set(ids).size!==ids.length||
    ids.some(id=>!catalog.some(c=>c.id===id)))return null;
 if(group.mode===undefined)return makeTiles(ids,catalog);
 if(group.mode==="mirror"){
  if(group.tiles!==undefined||group.cols!==undefined||group.rows!==undefined)return null;
  return ids.map(id=>({id,cols:1,rows:1,col:0,row:0}));
 }
 const {cols,rows,tiles}=group;
 if(group.mode!=="tiles"||!Number.isInteger(cols)||!Number.isInteger(rows)||cols<1||rows<1||cols>8||rows>8||cols*rows>32||
    !Array.isArray(tiles)||tiles.length!==ids.length)return null;
 const usedIds=new Set(), usedCells=new Set(), result=[];
 for(const t of tiles){
  if(!t||!ids.includes(t.id)||usedIds.has(t.id)||!Number.isInteger(t.col)||!Number.isInteger(t.row)||
     t.col<0||t.col>=cols||t.row<0||t.row>=rows)return null;
  const key=t.row*cols+t.col;
  if(usedCells.has(key))return null;
  usedIds.add(t.id);usedCells.add(key);
  result.push({id:t.id,cols,rows,col:t.col,row:t.row});
 }
 return result.sort((a,b)=>a.row-b.row||a.col-b.col);
}
function cleanGroups(list,catalog){
 if(!Array.isArray(list)||list.length>catalog.length)return null;
 const used=new Set(), keys=new Set(), result=[];
 for(const row of list){
  if(!row||typeof row.id!=="string"||!idRE.test(row.id)||Number(row.id.slice(1))>catalog.length||keys.has(row.id)||typeof row.name!=="string")return null;
  const name=row.name.trim();
  if(!name||name.length>36||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name))return null;
  const tiles=groupTiles(row,catalog);
  if(!tiles||tiles.some(x=>used.has(x.id)))return null;
  const members=tiles.map(x=>x.id);
  members.forEach(x=>used.add(x));
  keys.add(row.id);
  const config=row.mode==="tiles"?{mode:row.mode,cols:row.cols,rows:row.rows,tiles:tiles.map(({id,col,row})=>({id,col,row}))}:
    row.mode==="mirror"?{mode:row.mode}:{};
  result.push({id:row.id,name,members,...config});
 }
 return result.sort((a,b)=>a.id.localeCompare(b.id));
}
export function chooseStandby(plan,state,id){
 const requested=Object.values(state?.active||{}).find(g=>g.members.some(m=>m.id===id));
 if(requested)return {entry:requested,tile:requested.members.find(m=>m.id===id),revision:requested.revision};
 const tile=plan?.members?.find(m=>m.id===id);
 return tile?{entry:plan,tile,revision:state?.fallback?.[id]||plan.revision}:null;
}
function summary(state,catalog){
 return {ok:true,layout:state.layout,cabinets:catalog,commonMembers:cabinets.map(c=>c.id),active:Object.values(state.active).map(({members,...r})=>({...r,members:members.map(x=>x.id)}))};
}
const nextRevision=(state,plan)=>Math.max(state.seq,plan?.revision||0)+1;
const nameOf=request=>{
 try {return decodeURIComponent(request.headers.get("X-Video-Name")||"").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,180)||null;}catch{return null;}
};
async function prune(storage,state){
 const refs=new Set(Object.values(state.active).map(g=>g.sha256));
 for(const [key,entry] of await storage.list({prefix:"wall-group-meta:"})){
  const sha=key.slice("wall-group-meta:".length);
  if(refs.has(sha))continue;
  await storage.delete(Array.from({length:Math.ceil(entry.size/CHUNK)},(_,i)=>chunkKey(sha,i)));
  await storage.delete(key);
 }
}
async function readGroupFile(storage,hash,withBody){
 const entry=await storage.get(sizeKey(hash));
 if(!entry)return fail(404,"not_available");
 if(!withBody)return out(200,entry);
 // A storage transaction ensures a concurrent replace cannot remove chunks before read completes.
 const bytes=new Uint8Array(entry.size);
 for(let i=0;i*CHUNK<entry.size;i++){
   const chunk=await storage.get(chunkKey(hash,i));
   if(!chunk)return fail(404,"not_available");
   bytes.set(chunk,i*CHUNK);
 }
 return new Response(bytes,{headers:{"Content-Type":"video/mp4","X-Size":String(entry.size)}});
}
export async function handleGroupStorage(storage,req,env){
 const catalog=wallCabinets(env);
 const path=new URL(req.url).pathname, tail=path.slice(groupsPath.length);
 if(req.method==="GET"&&!tail)return out(200,summary(await storage.get(groupKey)||blankGroups(),catalog));
 const file=/^\/(meta|blob)\/([0-9a-f]{64})$/.exec(tail);
 if(file&&req.method==="GET")return storage.transaction(t=>readGroupFile(t,file[2],file[1]==="blob"));
 if(req.method!=="POST")return fail(405,"method_not_allowed");
 if(!tail){
  const body=await req.json().catch(()=>null);
  const next=cleanGroups(body?.groups,catalog);
  if(!next||!revisionOf(body?.expectedRevision))return fail(400,"invalid_groups");
  return storage.transaction(async t=>{
   const state=await t.get(groupKey)||blankGroups();
   if(state.layout.revision!==body.expectedRevision)return fail(409,"layout_changed");
   for(const active of Object.values(state.active)){
    const row=next.find(x=>x.id===active.id);
    if(!row||[...row.members].sort().join()!==active.members.map(m=>m.id).sort().join())return fail(409,"reset_active_group_first");
   }
   state.layout={revision:state.layout.revision+1,groups:next};
   await t.put(groupKey,state);
   return out(200,summary(state,catalog));
  });
 }
 const change=/^\/(g(?:[1-9]|1[0-2]))\/(media|reset)$/.exec(tail);
 if(!change)return fail(404,"not_available");
 const [,id,action]=change, upload=action==="media";
 let bytes,sha,duration,filename,expectedLayout,expectedActive,expectedPlan;
 if(upload){
  const a=req.headers.get("X-Group-Revision"), b=req.headers.get("X-Group-Active-Revision"), c=req.headers.get("X-Common-Revision");
  if(![a,b,c].every(x=>typeof x==="string"&&/^\d+$/.test(x)&&revisionOf(Number(x))))return fail(400,"invalid_revision");
  [expectedLayout,expectedActive,expectedPlan]=[a,b,c].map(Number);
  duration=Number(req.headers.get("X-Duration-Ms"));
  if(!Number.isInteger(duration)||duration<1000||duration>120000)return fail(400,"invalid_duration");
  bytes=new Uint8Array(await req.arrayBuffer());
  if(bytes.length<16||bytes.length>MAX||String.fromCharCode(...bytes.subarray(4,8))!=="ftyp")return fail(400,"not_mp4");
  sha=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(!hashRE.test(sha))return fail(400,"invalid_asset");
  filename=nameOf(req);
 }else{
  const body=await req.json().catch(()=>null);
  expectedLayout=body?.expectedRevision;expectedActive=body?.expectedActiveRevision;
  if(!revisionOf(expectedLayout)||!revisionOf(expectedActive))return fail(400,"invalid_revision");
 }
 return storage.transaction(async t=>{
  const state=await t.get(groupKey)||blankGroups(), plan=await t.get(PLAN)||null;
  if(state.layout.revision!==expectedLayout)return fail(409,"layout_changed");
  const prior=state.active[id];
  if((prior?.revision||0)!==expectedActive||(upload&&(plan?.revision||0)!==expectedPlan))return fail(409,"assignment_changed");
  const group=state.layout.groups.find(g=>g.id===id);
  if(!group)return fail(404,"group_not_found");
  if(!upload&&!prior)return out(200,summary(state,catalog));
  const revision=nextRevision(state,plan);
  state.seq=revision;
  if(upload){
   const members=groupTiles(group,catalog);
   if(!members)return fail(400,"invalid_groups");
   const config=group.mode==="tiles"?{mode:group.mode,cols:group.cols,rows:group.rows,tiles:group.tiles}:
     group.mode==="mirror"?{mode:group.mode}:{};
   const epochMs=Date.now()+KEEP;
   const existing=await t.get(sizeKey(sha));
   if(!existing){
    for(let i=0;i*CHUNK<bytes.length;i++)await t.put(chunkKey(sha,i),bytes.slice(i*CHUNK,(i+1)*CHUNK));
    await t.put(sizeKey(sha),{size:bytes.length});
   }
   state.active[id]={id,name:group.name,sha256:sha,bytes:bytes.length,durationMs:duration,epochMs,revision,members,nameOnDisk:filename,...config};
  }else{
   delete state.active[id];
   for(const {id:mid} of prior.members)state.fallback[mid]=revision;
  }
  await t.put(groupKey,state);
  await prune(t,state);
  return out(upload?201:200,summary(state,catalog));
 });
}

export async function clearGroupsForCommon(storage,state){
 if(!state)return;
 await storage.put(groupKey,{...state,active:{},fallback:{}});
 // Keep group blobs until the next explicit group operation. Existing downloads may still be in flight.
}
