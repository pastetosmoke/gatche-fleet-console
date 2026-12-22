// Browser side of /upload: encode the packed 960x1200 frames (WebCodecs) and wrap them in MP4.
window.wallKit=(()=>{
const FPS=30;
const u32=n=>[n>>>24&255,n>>>16&255,n>>>8&255,n&255], u16=n=>[n>>>8&255,n&255];
const str=s=>[...s].map(c=>c.charCodeAt(0));
function box(type,...parts){
 const size=8+parts.reduce((a,p)=>a+p.length,0), out=new Uint8Array(size);
 out.set(u32(size),0);out.set(str(type),4);let o=8;for(const p of parts){out.set(p,o);o+=p.length}return out;
}
const matrix=[...u32(65536),...u32(0),...u32(0),...u32(0),...u32(65536),...u32(0),...u32(0),...u32(0),...u32(0x40000000)];
function mp4(samples,keys,avcC,w,h){
 const n=samples.length, dur=n*100, zero=k=>new Array(k).fill(0);
 const ftyp=box("ftyp",[...str("isom"),...u32(512),...str("isomiso2avc1mp41")]);
 const mdat=box("mdat",...samples);
 const avc1=box("avc1",[...zero(6),...u16(1),...zero(16),...u16(w),...u16(h),...u32(0x480000),...u32(0x480000),...u32(0),...u16(1),...zero(32),...u16(24),255,255],box("avcC",avcC));
 const stbl=box("stbl",
  box("stsd",[...u32(0),...u32(1)],avc1),
  box("stts",[...u32(0),...u32(1),...u32(n),...u32(100)]),
  box("stss",[...u32(0),...u32(keys.length),...keys.flatMap(u32)]),
  box("stsc",[...u32(0),...u32(1),...u32(1),...u32(n),...u32(1)]),
  box("stsz",[...u32(0),...u32(0),...u32(n),...samples.flatMap(s=>u32(s.length))]),
  box("stco",[...u32(0),...u32(1),...u32(ftyp.length+8)]));
 const mdia=box("mdia",
  box("mdhd",[...u32(0),...u32(0),...u32(0),...u32(FPS*100),...u32(dur),...u16(0x55c4),...u16(0)]),
  box("hdlr",[...u32(0),...u32(0),...str("vide"),...zero(12),0]),
  box("minf",box("vmhd",[...u32(1),...zero(8)]),box("dinf",box("dref",[...u32(0),...u32(1)],box("url ",u32(1)))),stbl));
 const moov=box("moov",
  box("mvhd",[...u32(0),...u32(0),...u32(0),...u32(FPS*100),...u32(dur),...u32(65536),...u16(256),...zero(10),...matrix,...zero(24),...u32(2)]),
  box("trak",box("tkhd",[...u32(3),...u32(0),...u32(0),...u32(1),...u32(0),...u32(dur),...zero(16),...matrix,...u32(w*65536),...u32(h*65536)]),mdia));
 return new Blob([ftyp,mdat,moov],{type:"video/mp4"});
}
const seekTo=(v,t)=>new Promise((ok,ng)=>{const to=setTimeout(()=>ng(Error("動画の読み取りが止まりました")),8000);v.onseeked=()=>{clearTimeout(to);ok()};v.currentTime=t});
async function convert(v,draw,progress,stillSeconds=null){
 if(!("VideoEncoder" in window))throw Error("このブラウザーは変換に未対応です（Chrome / Edge を使ってください）");
 const out=document.createElement("canvas");out.width=960;out.height=1200;const g=out.getContext("2d");
 const samples=[],keys=[];let avcC=null,failed=null;
 const enc=new VideoEncoder({error:e=>{failed=e},output:(chunk,meta)=>{
  const b=new Uint8Array(chunk.byteLength);chunk.copyTo(b);samples.push(b);
  if(chunk.type==="key")keys.push(samples.length);
  const d=meta&&meta.decoderConfig&&meta.decoderConfig.description;
  if(d)avcC=new Uint8Array(d.slice?d.slice(0):d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength));
 }});
 try {
 enc.configure({codec:"avc1.4d0028",width:960,height:1200,bitrate:1500000,framerate:FPS,latencyMode:"quality",avc:{format:"avc"}});
 const still=stillSeconds!==null;
 if(!still)v.pause();
 const sec=still?stillSeconds:v.duration;
 if(!Number.isFinite(sec)||sec<1||sec>120)throw Error("表示時間は1〜120秒までです");
 const total=Math.round(sec*FPS);
 if(still)draw(g);
 for(let i=0;i<total;i++){
  if(!still){await seekTo(v,Math.min(v.duration-0.001,(i+0.5)/FPS));draw(g);}
  const frame=new VideoFrame(out,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)});
  try { enc.encode(frame,{keyFrame:i%FPS===0}); } finally { frame.close(); }
  while(!failed&&enc.encodeQueueSize>8)await new Promise(r=>setTimeout(r,5));
  if(failed)throw failed;
  if(i%15===0)progress(i,total);
 }
 await enc.flush();
 if(failed)throw failed;
 if(!avcC||samples.length!==total)throw Error("変換に失敗しました");
 return {blob:mp4(samples,keys,avcC,960,1200),ms:Math.round(total*1000/FPS)};
 } finally { if(enc.state!=="closed")enc.close(); }
}
async function post(path,body,headers){
 const r=await fetch(path,{method:"POST",body,headers,credentials:"same-origin"});
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(r.status+" "+(j.error||""));
 return j;
}
return {convert,post};
})();
