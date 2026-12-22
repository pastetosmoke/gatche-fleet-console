export const groupsPage = String.raw`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>画面グループ設定 | Fleet Console</title><style>
:root{font:15px system-ui,sans-serif;color:#241d37;background:#f5f2fc;--border:#d5cbea;--muted:#645a77}*{box-sizing:border-box}body{margin:0}header{background:#241b3a;color:#fff;padding:1rem max(1rem,calc((100vw - 1060px)/2));display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}header a{color:#fff}header b{letter-spacing:.1em}main{max-width:1060px;margin:auto;padding:1rem 1rem 3rem}h1{margin:.5rem 0;font-size:clamp(1.6rem,4vw,2.25rem)}h2{font-size:1.18rem;margin:.1rem 0 .45rem}h3{margin:0;font-size:1rem}.muted,p{color:var(--muted);line-height:1.55}.columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}.panel{background:white;border:1px solid var(--border);border-radius:15px;padding:1rem;box-shadow:0 3px 0 #e8e2f4}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin:.8rem 0}.unit,.activeRow{background:#faf8ff;border:1px solid var(--border);border-radius:8px;padding:.65rem}.unit{border-left:5px solid #aaa2b8}.unit[data-g=g1]{border-left-color:#654ab5}.unit[data-g=g2]{border-left-color:#287b64}.unit[data-g=g3]{border-left-color:#b17030}.unit[data-g=g4]{border-left-color:#3b68ad}.unit small{color:var(--muted)}label{display:grid;gap:.3rem}#names{display:grid;gap:.5rem}button,input,select{font:inherit;color:inherit;min-height:39px;max-width:100%}select,input:not([type=file]),button{padding:.45rem .6rem;border:1px solid #a89ac7;border-radius:7px;background:white}button{cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}button.primary{font-weight:700;background:#ffdf67;border-color:#806720}:focus-visible{outline:3px solid #4a69c5;outline-offset:2px}.line{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin:.65rem 0}.line label{flex:1 1 130px}.status{min-height:1.25em;margin:.4rem 0;color:#493277}.status[data-error=true]{color:#a32447}section+section.stack{margin-top:1rem}.form{display:grid;gap:.65rem}.previewBox{background:#231c35;border-radius:8px;min-height:80px;display:grid;place-items:center;overflow:hidden;margin:.7rem 0}.previewBox p{color:white;padding:.75rem;margin:0}.previewBox canvas{max-width:100%;max-height:320px;width:auto;height:auto}.activeRow{margin:.5rem 0;overflow-wrap:anywhere}.activeRow video{width:100%;max-height:320px;background:#17131e}.activeRow p{margin:.2rem 0}#progress{width:100%}[hidden]{display:none!important}@media(max-width:700px){.columns{grid-template-columns:1fr}}
</style><!--WALL_KIT--></head><body><header><b>FLEET CONSOLE</b><a href="/upload">映像コンテンツへ戻る</a></header>
<main><h1>画面グループ設定</h1><p>隣り合う筐体をつないで、グループごとに待機映像を流せます。グループ別に配信していない台は、従来の4台共通映像を使います。決済完了・排出演出はここでは変更しません。</p>
<div class="columns">
<section class="panel"><h2>1. グループを割り当てる</h2><p>正面から見た並びです。1台、横2台、縦2台、または4台の四角形で設定できます。</p>
<div class="grid" id="grid" aria-label="4台の位置とグループ"></div><div id="names"></div>
<div class="line"><button type="button" id="save" class="primary" disabled>グループ設定を保存</button><button type="button" id="undo" disabled>編集を取り消す</button></div>
<p>保存するだけでは、表示は切り替わりません。</p><p id="layoutMsg" class="status" role="status">設定を読み込み中…</p></section>
<section class="panel"><h2>2. グループに待機映像を配信</h2><div class="form">
<label>配信先グループ<select id="target" disabled></select></label>
<label>待機素材（動画・静止画）<input type="file" id="source" accept="video/*,image/jpeg,image/png,image/webp,.jpeg,.jpg,.png,.webp" disabled></label>
<div class="line"><label>画面への収め方<select id="fit" disabled><option value="cover">余白なし</option><option value="contain">全体を表示（余白あり）</option></select></label>
<label id="stillBox" hidden>静止画の1ループ（秒）<input type="number" id="seconds" min="1" max="120" step="1" value="20"></label></div></div>
<p id="geometry" class="muted"></p><div class="previewBox"><p id="placeholder">素材を選ぶと、グループ全体の表示を確認できます。</p><canvas id="preview" aria-label="グループ全体の切り抜きプレビュー" hidden></canvas></div>
<video id="inputVideo" muted playsinline preload="auto" hidden></video>
<div class="line"><button type="button" id="play" hidden>選んだ動画を再生</button><button type="button" id="publish" class="primary" disabled>このグループだけに配信</button></div>
<progress id="progress" max="100" aria-label="変換の進み具合" hidden></progress><p id="mediaMsg" class="status" role="status"></p></section>
</div><section class="panel" style="margin-top:1rem"><h2>配信中のグループ別待機映像</h2><p>Cloudflareの設定内容です。筐体での再生確認とは別です。</p><div id="active">読み込み中…</div></section>
</main><script>
(() => {
  const $=id=>document.getElementById(id);
  const keys=['g1','g2','g3','g4'], title=id=>'グループ'+(keys.indexOf(id)+1);
  const video=$('inputVideo'), canvas=$('preview');
  let db=null, picks={}, names={}, waiting=false, chosen=null, loadId=0, videoURL=null, playURL=null, raf=0;
  function tag(t,text){const el=document.createElement(t);if(text!==undefined)el.textContent=text;return el;}
  function say(id,msg,err=false){const e=$(id);e.textContent=msg;e.dataset.error=String(err);}
  const errors={
    invalid_groups:'重複しない1台・隣接する2台・4台で設定してください。',
    active_group_changed:'配信中のグループは、先に共通映像に戻してください。',
    invalid_duration:'長さは1〜120秒です。',
    not_mp4:'変換した動画を登録できませんでした。',
    login_required:'ログインが切れました。映像コンテンツからログインしてください。'
  };
  async function api(path,o={}){
    const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...o});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)throw Error(errors[j.error]||(r.status===409?'設定が競合しました。ページを更新してから再度お試しください。':r.status===401?errors.login_required:'処理に失敗しました（'+r.status+'）。'));
    return j;
  }
  const post=(p,v)=>api(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
  const saved=id=>db?.layout.groups.find(g=>g.id===id);
  function draft(){
    return db?keys.map(id=>({id,name:names[id]?.trim()||title(id),members:db.cabinets.map(c=>c.id).filter(c=>picks[c]===id).sort()})).filter(g=>g.members.length):[];
  }
  const canonical=gs=>JSON.stringify(gs.map(g=>[g.id,g.name,[...g.members].sort()]).sort((a,b)=>a[0].localeCompare(b[0])));
  const dirty=()=>!!db&&canonical(draft())!==canonical(db.layout.groups);
  function shape(g){
    const units=g?.members.map(id=>db.cabinets.find(c=>c.id===id));
    if(!units?.length||units.some(x=>!x))return null;
    const xs=units.map(x=>x.col),ys=units.map(x=>x.row);
    const cols=Math.max(...xs)-Math.min(...xs)+1,rows=Math.max(...ys)-Math.min(...ys)+1;
    return cols*rows===units.length?{cols,rows}:null;
  }
  function invalid(){
    const d=draft();
    for(const g of d)if(!shape(g))return g.name+'：同じ行または列で隣接した2台、または1台・4台を選んでください。';
    for(const a of db?.active||[]){
      const g=d.find(x=>x.id===a.id);
      if(!g||[...g.members].sort().join()!==[...a.members].sort().join())return (saved(a.id)?.name||a.name||title(a.id))+'は配信中です。割り当て変更の前に共通映像に戻してください。';
    }
    return '';
  }
  function controls(log=false){
    const error=invalid(), d=dirty(), group=saved($('target').value), s=shape(group);
    $('save').disabled=waiting||!d||!!error;$('undo').disabled=waiting||!d;
    document.querySelectorAll('[data-edit]').forEach(el=>el.disabled=waiting);
    document.querySelectorAll('[data-reset]').forEach(el=>el.disabled=waiting||d);
    $('target').disabled=waiting||d||!db?.layout.groups.length;$('source').disabled=waiting||d||!s;
    $('fit').disabled=waiting||d||!s;$('seconds').disabled=waiting||d;
    $('publish').disabled=waiting||d||!s||!chosen;
    $('play').hidden=!chosen||chosen.still;$('play').disabled=waiting;
    $('stillBox').hidden=!chosen?.still;
    $('geometry').textContent=s?s.cols+'列 × '+s.rows+'行（'+group.members.join('・')+'）':'まずグループを設定して保存してください。';
    if(log)say('layoutMsg',error||(d?'未保存の変更があります。':'保存済み'),!!error);
  }
  function namesUI(){
    const dest=$('names');dest.replaceChildren();
    for(const g of draft()){
      const label=tag('label',title(g.id)+'の名前'), input=tag('input');
      input.type='text';input.maxLength=40;input.value=names[g.id]??title(g.id);input.dataset.edit='1';
      input.oninput=()=>{names[g.id]=input.value;controls(true);};label.append(input);dest.append(label);
    }
  }
  function render(){
    const target=$('target'),prev=target.value;
    picks={};names={};
    for(const g of db.layout.groups){names[g.id]=g.name;g.members.forEach(id=>picks[id]=g.id);}
    const grid=$('grid');grid.replaceChildren();
    for(const c of [...db.cabinets].sort((a,b)=>a.row-b.row||a.col-b.col)){
      const label=tag('label'), select=tag('select');
      label.className='unit';label.dataset.g=picks[c.id]||'';
      label.append(tag('strong',c.id),tag('small',['上段','下段'][c.row]+'・'+['左','右'][c.col]));
      select.setAttribute('aria-label',c.id+' のグループ'); select.dataset.edit='1';
      select.append(new Option('共通映像のみ',''),...keys.map(id=>new Option(title(id),id)));
      select.value=picks[c.id]||'';
      select.onchange=()=>{picks[c.id]=select.value;label.dataset.g=select.value; namesUI();controls(true);};
      label.append(select);grid.append(label);
    }
    namesUI();
    target.replaceChildren(...db.layout.groups.map(g=>new Option(g.name+'（'+g.members.join('・')+'）',g.id)));
    if(!target.options.length)target.append(new Option('保存済みグループなし',''));
    else if(saved(prev))target.value=prev;
    renderActive();controls();paint();
  }
  function renderActive(){
    const root=$('active');root.replaceChildren();
    const active=db.active||[];
    if(playURL){URL.revokeObjectURL(playURL);playURL=null;}
    for(const a of active){
      const card=tag('article');card.className='activeRow';
      const titleText=a.name||saved(a.id)?.name||title(a.id);
      const h=tag('h3',titleText+(a.epochMs>Date.now()?'（切替待ち）':'（配信設定済み）'));
      if(a.epochMs>Date.now())setTimeout(()=>{h.textContent=titleText+'（配信設定済み）';},Math.min(120000,a.epochMs-Date.now()+20));
      const desc=tag('p',[a.nameOnDisk||'映像ID '+a.sha256.slice(0,12),(a.durationMs/1000).toFixed(1)+'秒','rev'+a.revision,a.members.join('・')].join(' / '));
      const line=tag('div');line.className='line';const play=tag('button','登録した映像を見る'), reset=tag('button','このグループを共通映像に戻す');
      reset.dataset.reset='1';reset.onclick=()=>revert(a);play.onclick=()=>watch(a,card,play);
      line.append(play,reset);card.append(h,desc,line);root.append(card);
    }
    const common=db.cabinets.map(c=>c.id).filter(id=>!active.some(g=>g.members.includes(id)));
    if(common.length)root.append(tag('p','共通映像：'+common.join('・')));
  }
  async function watch(a,card,button){
    const prior=card.querySelector('video');if(prior){prior.play().catch(()=>{});return;}
    button.disabled=true;
    try{
      const r=await fetch('/api/groups/'+a.id+'/media/'+a.sha256,{credentials:'same-origin',cache:'no-store'});
      if(!r.ok)throw Error('映像を取得できませんでした。');
      const blob=await r.blob();if(!card.isConnected)return;
      $('active').querySelectorAll('video').forEach(v=>v.remove());
      if(playURL)URL.revokeObjectURL(playURL);
      const v=tag('video');v.muted=v.controls=v.playsInline=true;v.setAttribute('aria-label','登録済みの待機映像');
      v.src=playURL=URL.createObjectURL(blob);card.append(v);v.play().catch(()=>{});
    }catch(e){say('mediaMsg',e.message,true);}finally{button.disabled=false;}
  }
  const setDb=value=>{db=value;render();};
  $('save').onclick=async()=>{
    if(waiting||!db||!dirty()||invalid())return;
    waiting=true;controls();say('layoutMsg','保存中…');
    try{setDb(await post('/api/groups',{expectedRevision:db.layout.revision,groups:draft()}));say('layoutMsg','保存しました。配信中の映像は変えていません。');}
    catch(e){say('layoutMsg',e.message,true);}finally{waiting=false;controls();}
  };
  $('undo').onclick=()=>{if(db&&!waiting){render();say('layoutMsg','編集を取り消しました。');}};
  function draw(g,src,w,h,s,fit){
    const lw=s.cols*480,lh=s.rows*600, sw=src.videoWidth||src.width,sh=src.videoHeight||src.height;
    const f=(fit==='contain'?Math.min:Math.max)(lw/sw,lh/sh),dw=sw*f,dh=sh*f;
    g.save();g.scale(w/lw,h/lh);g.fillStyle='#000';g.fillRect(0,0,lw,lh);
    g.drawImage(src,(lw-dw)/2,(lh-dh)/2,dw,dh);g.restore();
  }
  function paint(){
    const s=shape(saved($('target').value));
    const ready=!!(s&&chosen&&(chosen.still||video.readyState>=2));
    canvas.hidden=!ready;$('placeholder').hidden=ready;
    if(!ready)return;
    const w=s.cols*480,h=s.rows*600;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const g=canvas.getContext('2d');draw(g,chosen.still?chosen.bitmap:video,w,h,s,$('fit').value);
    g.save();g.strokeStyle='#fff';g.lineWidth=3;g.setLineDash([12,10]);
    for(let i=1;i<s.cols;i++){g.beginPath();g.moveTo(i*480,0);g.lineTo(i*480,h);g.stroke();}
    for(let i=1;i<s.rows;i++){g.beginPath();g.moveTo(0,i*600);g.lineTo(w,i*600);g.stroke();}
    g.restore();
  }
  function release(){
    video.pause();video.removeAttribute('src');video.load();
    if(videoURL){URL.revokeObjectURL(videoURL);videoURL=null;}
    chosen?.bitmap?.close();chosen=null;cancelAnimationFrame(raf);raf=0;
  }
  $('source').onchange=async()=>{
    const file=$('source').files[0];
    if(!file||waiting)return;
    const seq=++loadId;release();controls();paint();say('mediaMsg','素材を読み込み中…');
    try{
      const still=/^image\/(?:jpeg|png|webp)$/i.test(file.type)||/\.(?:jpe?g|png|webp)$/i.test(file.name);
      if(still){
        if(file.size>20*1024*1024)throw Error('静止画は20MBまでです。');
        const bitmap=await createImageBitmap(file);
        if(seq!==loadId){bitmap.close();return;}
        if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>36000000||Math.max(bitmap.width,bitmap.height)>8192){bitmap.close();throw Error('静止画は長辺8192px、3600万画素までです。');}
        chosen={file,bitmap,still};
      }else{
        if(/^image\//i.test(file.type)||/\.(?:gif|svg|bmp|heic|heif|avif|tiff?)$/i.test(file.name))throw Error('静止画はJPEG・PNG・WebPを選んでください。');
        const url=URL.createObjectURL(file);
        videoURL=url;video.src=url;
        await new Promise((resolve,reject)=>{
          const onload=()=>finish();
          const onerror=()=>finish(Error('この動画を開けません。MP4など、再生できる形式を選んでください。'));
          const timer=setTimeout(onerror,10000);
          const finish=e=>{clearTimeout(timer);video.removeEventListener('loadeddata',onload);video.removeEventListener('error',onerror);e?reject(e):resolve();};
          video.addEventListener('loadeddata',onload,{once:true});video.addEventListener('error',onerror,{once:true});
          if(video.readyState>=2)onload();
        });
        if(seq!==loadId)return;
        if(!Number.isFinite(video.duration)||video.duration<1||video.duration>120)throw Error('動画は1〜120秒にしてください。');
        chosen={file,still};
      }
      say('mediaMsg','選択中：'+file.name);
    }catch(e){if(seq===loadId){release();say('mediaMsg',e instanceof DOMException?'この画像を開けません。JPEG・PNG・WebPを選んでください。':e.message,true);}}
    if(seq===loadId){controls();paint();}
  };
  $('target').onchange=()=>{controls();paint();};
  $('fit').onchange=paint;
  $('play').onclick=()=>{if(video.paused){if(video.ended)video.currentTime=0;video.play().catch(()=>say('mediaMsg','再生できませんでした。',true));}else video.pause();};
  video.addEventListener('play',()=>{ $('play').textContent='一時停止';cancelAnimationFrame(raf);const tick=()=>{if(!waiting)paint();if(!video.paused)raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);});
  video.addEventListener('pause',()=>{ $('play').textContent='選んだ動画を再生';cancelAnimationFrame(raf); });
  video.addEventListener('seeked',()=>{if(!waiting)paint();});
  $('publish').onclick=async()=>{
    const group=saved($('target').value),s=shape(group);
    if(waiting||dirty()||!group||!s||!chosen)return;
    const {file,still,bitmap}=chosen, sec=still?Number($('seconds').value):null, fit=$('fit').value;
    if(still&&(!Number.isInteger(sec)||sec<1||sec>120)){say('mediaMsg','表示秒数は1〜120の整数にしてください。',true);return;}
    if(!window.wallKit){say('mediaMsg','変換機能を読み込めませんでした。画面を更新してください。',true);return;}
    if(!confirm(group.name+'（'+group.members.join('・')+'）だけの待機映像を変更しますか？'))return;
    waiting=true;controls();video.pause();const progress=$('progress');progress.value=0;progress.hidden=false;
    say('mediaMsg','変換の準備中…');
    try{
      const out=await window.wallKit.convert(video,g=>draw(g,still?bitmap:video,960,1200,s,fit),(i,total)=>{progress.value=Math.round(i*100/total);},sec);
      if(out.blob.size>25*1024*1024)throw Error('変換した素材は25MBまでです。');
      progress.value=100;say('mediaMsg','配信設定を送信中…');
      setDb(await api('/api/groups/'+group.id+'/media',{method:'POST',body:out.blob,headers:{'Content-Type':'video/mp4','X-Duration-Ms':String(out.ms),'X-Video-Name':encodeURIComponent(file.name.slice(0,180).toWellFormed()),'X-Group-Revision':String(db.layout.revision),'X-Group-Active-Revision':String(db.active.find(x=>x.id===group.id)?.revision||0)}}));
      say('mediaMsg',group.name+'の配信を設定しました。他の筐体への配信は変えていません。');
    }catch(e){say('mediaMsg',e.message,true);}finally{waiting=false;progress.hidden=true;controls();paint();}
  };
  async function revert(group){
    if(waiting||dirty())return;
    if(!confirm((saved(group.id)?.name||group.name||title(group.id))+'（'+group.members.join('・')+'）を共通映像に戻しますか？'))return;
    waiting=true;controls();
    try{setDb(await post('/api/groups/'+group.id+'/reset',{expectedRevision:db.layout.revision,expectedActiveRevision:group.revision}));say('mediaMsg','このグループだけを共通映像に戻しました。');}
    catch(e){say('mediaMsg',e.message,true);}finally{waiting=false;controls();}
  }
  window.addEventListener('pagehide',()=>{loadId++;release();if(playURL)URL.revokeObjectURL(playURL);});
  api('/api/groups').then(d=>{setDb(d);say('layoutMsg','保存済み');}).catch(e=>{say('layoutMsg',e.message,true);$('active').replaceChildren(tag('p','配信状況を取得できませんでした。'));});
})();
</script></body></html>`;
