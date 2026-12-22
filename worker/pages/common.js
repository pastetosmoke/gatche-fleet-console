// Shared by every screen: data access and the small formatting helpers.
window.fc=(()=>{
const post=async(path,body,headers)=>{
  const r=await fetch(path,{method:"POST",body,headers:headers||{"Content-Type":"application/json"},credentials:"same-origin"});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(ERR[j.error]||(r.status+" "+(j.error||"")));
  return j;
};
const ERR={over_capacity:"容量を超えます",over_stock:"在庫より多い数です",invalid_number:"数値を確認してください",already_settled:"この月は精算済みです",uncollected_cash:"未集金の現金売上があります。先に集金額を登録してください",login_required:"ログインし直してください"};
const jst=(at)=>new Date(at+9*3600000).toISOString();
const LINE={sale:e=>["¥","#FFCE3A","販売 "+e.qty+"個",yen(e.amt)+" · "+PAY[e.pay][0]+(e.refunded?" · 返金済み":"")],
  restock:e=>["＋","#37D3A4","補充 "+e.qty+"個",e.product],adjust:e=>["≠","#FFA23A","在庫を登録","差 "+e.qty],
  collect:e=>["✓","#8DB9FF","集金を登録",yen(e.amount)+"（計算 "+yen(e.expected)+"）"],
  setup:e=>["→","#8DB9FF","機体の設定を保存",e.product],settle:e=>["✓","#37D3A4",e.month+" の精算を確定",yen(e.amt)]};
const yen=n=>(n<0?"−":"")+"¥"+Math.abs(Number(n||0)).toLocaleString("en-US");
const PAY={cash:["現金","#FFCE3A"],cr:["クレジット","#5C9DFF"],ic:["交通系IC","#37D3A4"],em:["電子マネー","#FF8FC7"],qr:["QRコード","#A98BFF"],un:["種別不明","#D5D4E2"]};
const api={
  post,yen,PAY,
  COLOR:{"M-31":"#5C9DFF","M-32":"#37D3A4","M-33":"#FF6257","M-34":"#FFCE3A"},
  line(e){const [mark,color,title,detail]=LINE[e.type](e);return {mark,color,title,detail}},
  odometer(total){
    let lead=true;
    const digits=("000000"+total).slice(-6).split("").map((ch,k)=>{if(ch!=="0"||k===5)lead=false;return {off:(-Number(ch)*1.2).toFixed(1)+"em",cls:lead?"odo-c odo-h":"odo-c"}});
    return {odoHi:digits.slice(0,3),odoLo:digits.slice(3),odoComma:total>=1000};
  },
  day:at=>jst(at).slice(0,10), month:at=>jst(at).slice(0,7), time:at=>jst(at).slice(11,16),
  md:at=>Number(jst(at).slice(5,7))+"/"+Number(jst(at).slice(8,10)),
  par:g=>g%2?"A":"B",
  online:(d,id)=>!!(d.seen[id]&&d.now-d.seen[id].at<90000),
  sales:d=>d.log.filter(e=>e.type==="sale"&&!e.refunded),
  sum:(list,key)=>list.reduce((a,e)=>a+(e[key]||0),0),
  csv(name,rows){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob(["﻿"+rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n")],{type:"text/csv"}));
    a.download=name;a.click();
  },
  // Every screen's logic starts from this: poll the records, keep the clock, offer the sound toggle.
  attach(screen){
    const load=async()=>{
      try{const r=await fetch("/api/ops",{credentials:"same-origin"});if(r.status===401){location.href="/login";return}
        if(r.ok)screen.setState({d:await r.json(),clock:api.time(Date.now())});}catch(e){}
    };
    load();screen._poll=setInterval(load,10000);
  },
  detach(screen){clearInterval(screen._poll)},
  async act(screen,action,done){
    clearTimeout(screen._note);screen._note=setTimeout(()=>screen.setState({note:""}),5000);
    try{const d=await post("/api/ops/act",JSON.stringify(action));screen.setState({d,note:done||"登録しました"});api.tone(screen,988);return true}
    catch(e){screen.setState({note:"失敗: "+e.message});api.tone(screen,196);return false}
  },
  tone(screen,freq){
    if(!screen.state.sound)return;
    const ac=screen._ac||(screen._ac=new AudioContext()),o=ac.createOscillator(),g=ac.createGain();
    o.frequency.value=freq;g.gain.setValueAtTime(.06,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.25);
    o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+.26);
  },
  header(screen){
    const S=screen.state;
    return {fx:"fx-on",clock:S.clock,note:S.note,hasNote:!!S.note,
      soundOn:!!S.sound,soundCls:S.sound?"bt-y":"",
      soundPath:S.sound?"M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13":"M22 9l-6 6M16 9l6 6",
      toggleSound:()=>screen.setState({sound:!S.sound})};
  },
};
return api;
})();
