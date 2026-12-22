export const groupsPage = String.raw`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>画面グループ設定 | Fleet Console</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&amp;family=M+PLUS+Rounded+1c:wght@500;700;800;900&amp;display=swap"><style>
@font-face{font-family:Nunito;font-weight:700 900;font-display:swap;src:url("/assets/20fc9b6fc618e7c3c68d3ac750a2a5dfbceb") format("woff2")}
:root{--ink:#1e1b3a;--muted:#56527a;--sky:#8ad4eb;--yellow:#ffce3a;--mint:#37d3a4;--blue:#8db9ff;--rose:#ffa9cb;--paper:#fff;--wash:#eff9ff;--edge:2.5px solid var(--ink);font-family:"M PLUS Rounded 1c",Nunito,"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;font-weight:700;font-size:14px;line-height:1.4;color:var(--ink);background:var(--sky)}
*{box-sizing:border-box}body{margin:0;min-height:100svh;background:var(--sky) radial-gradient(#1e1b3a19 1px,transparent 1px) 0 0/13px 13px}a{color:var(--ink)}p{margin:.52rem 0;color:var(--muted);line-height:1.58}button,input,select{font:inherit;color:inherit}
.group-shell{width:min(calc(100% - 32px),1250px);margin:auto}.group-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:15px 0}.group-brand{display:flex;gap:10px;align-items:center;text-decoration:none}.group-logo{display:inline-block;position:relative;flex:none;width:40px;height:40px;border:var(--edge);border-radius:50%;background:linear-gradient(#ff6257 0 50%,white 50%);box-shadow:0 3px 0 var(--ink)}.group-logo:before,.group-logo:after{content:"";position:absolute}.group-logo:before{top:calc(50% - 1px);border-top:var(--edge);width:100%}.group-logo:after{height:12px;width:12px;border:2px solid var(--ink);border-radius:50%;background:#fff;top:calc(50% - 7px);left:calc(50% - 7px)}.group-wordmark,.disp,h1,h2{font-family:"Dela Gothic One","M PLUS Rounded 1c",Nunito,"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;font-weight:900}.group-wordmark{font-size:19px;line-height:1;letter-spacing:-.04em}.group-edition{display:block;color:var(--ink);font-size:10px;font-weight:900;letter-spacing:.13em;margin-top:4px}.group-head-links{display:flex;gap:7px;flex-wrap:wrap}.group-shortcut{background:#fff;border:var(--edge);border-radius:999px;padding:.4rem .65rem;box-shadow:0 2px 0 var(--ink);font-weight:900;font-size:.83rem;text-decoration:none}.group-shortcut:hover{background:#e9f8ff}.group-shortcut[aria-current=page]{background:var(--yellow)}
.group-body{padding-bottom:9rem}.group-title{margin:1px 0 16px;border:var(--edge);background:var(--yellow);border-radius:22px;box-shadow:0 5px 0 var(--ink);padding:clamp(.85rem,3vw,1.25rem);display:flex;gap:.5rem 1.25rem;align-items:center;flex-wrap:wrap}.group-title h1{margin:0;font-size:clamp(1.55rem,4.2vw,2.55rem);line-height:1.2;letter-spacing:-.05em}.group-title p{color:var(--ink);max-width:65ch;margin:.3rem 0 0}.group-kicker{display:inline-flex;align-items:center;justify-content:center;border:2px solid var(--ink);border-radius:999px;background:#fff;padding:.18rem .56rem;font:900 .75rem Nunito,sans-serif;letter-spacing:.07em;white-space:nowrap}
.columns{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:14px;align-items:start}.panel{min-width:0;background:var(--paper);border:var(--edge);border-radius:22px;padding:clamp(.7rem,2vw,1rem);box-shadow:0 5px 0 var(--ink)}.group-section-title{display:flex;align-items:center;gap:9px;background:var(--blue);padding:.48rem .65rem;border:var(--edge);border-radius:13px}.group-section-title.mint{background:var(--mint)}.group-section-title.rose{background:var(--rose)}.group-section-title h2{font-size:clamp(1rem,2.8vw,1.27rem);margin:0;letter-spacing:-.055em}.group-section-title b{display:grid;place-items:center;flex:none;min-width:2.05em;height:2.05em;border:2px solid var(--ink);box-shadow:0 2px 0 var(--ink);border-radius:50%;background:#fff;font-family:Nunito,sans-serif;font-weight:900}.group-active-panel{margin-top:16px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.52rem;margin:.72rem 0}.unit,.activeRow{min-width:0;background:var(--wash);border:2px solid var(--ink);border-radius:14px;padding:.67rem}.unit{border-left:8px solid #d5d4e2}.unit[data-g=g1]{border-left-color:#5c9dff}.unit[data-g=g2]{border-left-color:#37d3a4}.unit[data-g=g3]{border-left-color:#ff9042}.unit[data-g=g4]{border-left-color:#e278b7}.unit strong{font:900 1.3rem/1 Nunito,sans-serif;letter-spacing:-.03em}.unit small{color:var(--muted);font-size:.76rem}.activeRow{margin:.55rem 0;overflow-wrap:anywhere}.activeRow p{margin:.25rem 0}.activeRow h3{margin:0;font-weight:900;font-size:1.05rem}.activeRow video{width:100%;max-height:320px;border-radius:8px;background:var(--ink)}
label{display:grid;gap:.29rem;font-weight:800;min-width:0}#names{display:grid;gap:.61rem}button,input,select{min-height:42px;max-width:100%}select,input:not([type=file]),button,.file-picker{border:var(--edge);border-radius:12px;background:#fff;padding:.42rem .6rem}select,input:not([type=file]){width:100%;font-weight:800}select{padding-right:.22rem}button{cursor:pointer;font-weight:900;box-shadow:0 4px 0 var(--ink);transition:transform .09s ease,box-shadow .09s ease,background-color .15s ease}button:not(:disabled):hover{transform:translateY(-2px);box-shadow:0 6px 0 var(--ink)}button:not(:disabled):active{transform:translateY(3px);box-shadow:0 1px 0 var(--ink)}button.primary{background:var(--yellow)}button:disabled{cursor:not-allowed;background:#ececf3;color:#56527a;box-shadow:0 2px 0 var(--ink)}select:disabled,input:disabled{background:#ececf3;color:#56527a;cursor:not-allowed}:focus-visible{outline:3px solid #2f6bff;outline-offset:3px}
.line{display:flex;gap:.55rem;align-items:center;flex-wrap:wrap;margin:.65rem 0}.line label{flex:1 1 130px}.status{min-height:1.25em;margin:.4rem 0;color:var(--ink);font-weight:800}.status[data-error=true]{color:#991d37}.form{display:grid;gap:.62rem}.file-picker{display:flex;align-items:center;min-width:0}.file-picker input{font-size:.83rem;display:block;min-height:auto;width:100%}.file-picker input::file-selector-button{font:inherit;background:var(--blue);border:2px solid var(--ink);border-radius:8px;margin:0 .42rem 0 0;padding:.32rem .48rem;cursor:pointer}.file-picker input:disabled::file-selector-button{background:#ececf3;cursor:not-allowed}
#geometry{font-weight:900}.previewBox{border:var(--edge);background:var(--ink);border-radius:13px;min-height:94px;display:grid;place-items:center;overflow:hidden;margin:.67rem 0}.previewBox p{color:#fff;padding:.75rem;margin:0;text-align:center}.previewBox canvas{max-width:100%;max-height:320px;width:auto;height:auto;object-fit:contain}#progress{width:100%;accent-color:#25836a}[hidden]{display:none!important}
.layoutEditor{border:var(--edge);border-radius:14px;padding:.63rem;margin:0;min-width:0;background:#f7fcff}.layoutEditor legend{font-weight:900;border:2px solid var(--ink);border-radius:999px;background:var(--blue);padding:.13rem .53rem}.slots{display:grid;gap:.33rem;margin:.55rem 0}.slot{font-size:.77rem}.slot select{padding:.25rem .18rem;width:100%;min-width:0;border-radius:8px;font-size:.84rem}.slotEmpty{background:#e6ecf2;color:#4d5068}.line.compact{align-items:end;margin:.47rem 0}.line.compact label{flex-basis:84px}.groupHelp{font-size:.83rem;margin:.4rem 0}
@media(max-width:740px){.columns{grid-template-columns:1fr}.group-head{padding:11px 0;gap:10px}.group-title{margin-bottom:13px}.group-shell{width:calc(100% - 24px)}}
@media(max-width:420px){.group-head-links{gap:5px}.group-shortcut{font-size:11px;padding:.28rem .38rem}.group-wordmark{font-size:16px}.group-title h1{font-size:1.47rem}.group-kicker{font-size:.67rem}.panel{border-radius:17px;padding:.65rem}.unit{padding:.5rem;border-left-width:6px}.slot select{font-size:.75rem}}
@media(prefers-reduced-motion:reduce){button{transition:none}}
</style><!--WALL_KIT--></head><body>
<header class="group-head group-shell"><a class="group-brand" href="/home" aria-label="Fleet Console ホーム"><span class="group-logo" aria-hidden="true"></span><span class="group-wordmark">FLEET CONSOLE<span class="group-edition">SIM GAME EDITION</span></span></a>
<nav class="group-head-links" aria-label="画面のショートカット"><a class="group-shortcut" href="/garage">機体台帳</a><a class="group-shortcut" href="/upload">映像コンテンツ</a><a class="group-shortcut" href="/groups" aria-current="page">グループ設定</a></nav></header>
<main class="group-shell group-body"><div class="group-title"><span class="group-kicker">SCREEN GROUPS</span><div><h1>グループ設定</h1><p>グループごとに待機映像を設定。各台に全画面で流すか、1本を分割して連屏にするか選べます。</p></div></div>
<div class="columns">
<section class="panel" aria-labelledby="groupsTitle"><div class="group-section-title"><b aria-hidden="true">01</b><h2 id="groupsTitle">グループを割り当てる</h2></div><p>各筐体の所属を選びます。離れた台や3台も選べます。分割連屏では、この下で映像上の位置を変えられます。</p>
<div class="grid" id="grid" aria-label="筐体と所属グループ"></div><div id="names"></div>
<div class="line"><button type="button" id="save" class="primary" disabled>グループ設定を保存</button><button type="button" id="undo" disabled>編集を取り消す</button></div>
<p>保存するだけでは、表示は切り替わりません。</p><p id="layoutMsg" class="status" role="status">設定を読み込み中…</p></section>
<section class="panel" aria-labelledby="mediaTitle"><div class="group-section-title mint"><b aria-hidden="true">02</b><h2 id="mediaTitle">待機映像を配信</h2></div><div class="form">
<label>配信先グループ<select id="target" disabled></select></label>
<label>待機素材（動画・静止画）<span class="file-picker"><input type="file" id="source" accept="video/*,image/jpeg,image/png,image/webp,.jpeg,.jpg,.png,.webp" disabled></span></label>
<div class="line"><label>画面への収め方<select id="fit" disabled><option value="cover">余白なし</option><option value="contain">全体を表示（余白あり）</option></select></label>
<label id="stillBox" hidden>静止画の1ループ（秒）<input type="number" id="seconds" min="1" max="120" step="1" value="20"></label></div></div>
<p id="geometry" class="muted"></p><div class="previewBox"><p id="placeholder">素材を選ぶと、グループ全体の表示を確認できます。</p><canvas id="preview" aria-label="グループ全体の切り抜きプレビュー" hidden></canvas></div>
<video id="inputVideo" muted playsinline preload="auto" hidden></video>
<div class="line"><button type="button" id="play" hidden>選んだ動画を再生</button><button type="button" id="publish" class="primary" disabled>このグループだけに配信</button></div>
<progress id="progress" max="100" aria-label="変換の進み具合" hidden></progress><p id="mediaMsg" class="status" role="status"></p></section>
</div><section class="panel group-active-panel" aria-labelledby="activeTitle"><div class="group-section-title rose"><b aria-hidden="true">03</b><h2 id="activeTitle">配信中のグループ別待機映像</h2></div><p>配信サーバーの設定内容です。筐体での再生確認とは別です。</p><div id="active">読み込み中…</div></section>
</main><!--FLEET_NAV--><script>
(() => {
  const $=id=>document.getElementById(id);
  let keys=['g1','g2','g3','g4']; const title=id=>'グループ'+id.slice(1);
  const video=$('inputVideo'), canvas=$('preview');
  let db=null, picks={}, names={}, configs={}, waiting=false, chosen=null, loadId=0, videoURL=null, playURL=null, raf=0;
  function tag(t,text){const el=document.createElement(t);if(text!==undefined)el.textContent=text;return el;}
  function say(id,msg,err=false){const e=$(id);e.textContent=msg;e.dataset.error=String(err);}
  const errors={
    invalid_groups:'グループの台数、表示位置、名前を確認してください。',
    reset_active_group_first:'配信中のグループは、所属を変える前に共通映像に戻してください。',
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
  const sortIDs=ids=>[...ids].sort();
  const sameIDs=(a,b)=>sortIDs(a).join()===sortIDs(b).join();
  const membersOf=group=>db.cabinets.filter(c=>picks[c.id]===group).map(c=>c.id);
  function physical(members){
    const units=db.cabinets.filter(c=>members.includes(c.id));
    if(!units.length||units.length!==members.length)return null;
    const xs=units.map(x=>x.col),ys=units.map(x=>x.row), left=Math.min(...xs), top=Math.min(...ys);
    const cols=Math.max(...xs)-left+1,rows=Math.max(...ys)-top+1;
    return {mode:'tiles',cols,rows,tiles:units.map(x=>({id:x.id,col:x.col-left,row:x.row-top}))};
  }
  function ordered(tiles){return [...tiles].sort((a,b)=>a.row-b.row||a.col-b.col||a.id.localeCompare(b.id));}
  function draft(){
    return db?keys.map(id=>{
      const members=membersOf(id), name=names[id]?.trim()||title(id), old=saved(id);
      const cfg=configs[id]||(!old||!sameIDs(old.members,members)?physical(members):null);
      const group={id,name,members};
      if(cfg?.mode==='mirror')return {...group,mode:'mirror'};
      if(cfg?.mode==='tiles')return {...group,mode:'tiles',cols:cfg.cols,rows:cfg.rows,tiles:ordered(cfg.tiles)};
      return group;
    }).filter(g=>g.members.length):[];
  }
  const canonical=gs=>JSON.stringify(gs.map(g=>[g.id,g.name,sortIDs(g.members),g.mode||'',g.cols??null,g.rows??null,
    g.tiles?ordered(g.tiles).map(t=>[t.id,t.col,t.row]):null]).sort((a,b)=>a[0].localeCompare(b[0])));
  const dirty=()=>!!db&&canonical(draft())!==canonical(db.layout.groups);
  function shape(g){
    if(!g?.members.length)return null;
    if(g.mode==='mirror')return {mode:'mirror',cols:1,rows:1,tiles:g.members.map(id=>({id,col:0,row:0}))};
    const s=g.mode==='tiles'?g:physical(g.members);
    if(!s||!Number.isInteger(s.cols)||!Number.isInteger(s.rows)||s.cols<1||s.rows<1||s.cols>8||s.rows>8||s.cols*s.rows>32||
      !Array.isArray(s.tiles)||!sameIDs(s.tiles.map(x=>x.id),g.members)||
      s.tiles.some(x=>!Number.isInteger(x.col)||!Number.isInteger(x.row)||x.col<0||x.row<0||x.col>=s.cols||x.row>=s.rows)||
      new Set(s.tiles.map(x=>x.col+':'+x.row)).size!==s.tiles.length)return null;
    return {...s,mode:'tiles',tiles:ordered(s.tiles)};
  }
  function capture(g){return configs[g.id]||{...(g.mode?g:physical(g.members))};}
  function resize(cfg,members,cols,rows){
    const tiles=(cfg.tiles||[]).filter(t=>members.includes(t.id)&&t.col<cols&&t.row<rows);
    for(const id of members.filter(id=>!tiles.some(t=>t.id===id))){
      for(let i=0;i<cols*rows;i++){
        const col=i%cols,row=Math.floor(i/cols);
        if(!tiles.some(t=>t.col===col&&t.row===row)){tiles.push({id,col,row});break;}
      }
    }
    return {mode:'tiles',cols,rows,tiles};
  }
  function syncMembers(group,newMember){
    const cfg=configs[group], members=membersOf(group);
    if(!members.length||cfg?.mode!=='tiles')return;
    if(!newMember){configs[group]={...cfg,tiles:cfg.tiles.filter(t=>members.includes(t.id))};return;}
    let {cols,rows}=cfg;
    if(cols*rows<members.length){if(cols<4)cols++;else if(rows<4)rows++;}
    configs[group]=resize(cfg,members,cols,rows);
  }
  function invalid(){
    const d=draft();
    for(const g of d)if(!shape(g))return g.name+'：全ての所属筐体を、重ならない位置に置いてください。';
    for(const a of db?.active||[]){
      const g=d.find(x=>x.id===a.id);
      if(!g||!sameIDs(g.members,a.members))return (saved(a.id)?.name||a.name||title(a.id))+'は配信中です。所属を変更する前に共通映像に戻してください。';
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
    $('geometry').textContent=!s?'まずグループを設定して保存してください。':
      s.mode==='mirror'?'各台に全画面（'+group.members.join('・')+'）':
      s.cols+'列 × '+s.rows+'行（'+group.members.length+'台、空き'+(s.cols*s.rows-group.members.length)+'か所）';
    if(log)say('layoutMsg',error||(d?'未保存の変更があります。':'保存済み'),!!error);
  }
  function namesUI(){
    const dest=$('names');dest.replaceChildren();
    for(const g of draft()){
      const editor=tag('fieldset');editor.className='layoutEditor';
      const legend=tag('legend',title(g.id)+'（'+g.members.length+'台）');
      const nameBox=tag('label',title(g.id)+'の名前'), input=tag('input');
      input.type='text';input.maxLength=36;input.value=names[g.id]??title(g.id);input.dataset.edit='1';
      input.oninput=()=>{names[g.id]=input.value;controls(true);};nameBox.append(input);
      const line=tag('div');line.className='line compact';
      const label=tag('label','表示方法'), mode=tag('select');
      mode.setAttribute('aria-label',title(g.id)+'の表示方法');mode.dataset.edit='1';
      mode.append(new Option('1本を分割して連屏','tiles'),new Option('各台に同じ映像を全画面','mirror'));
      mode.value=g.mode||'tiles';
      mode.onchange=()=>{
        const previous=capture(g);
        configs[g.id]=mode.value==='mirror'?{...previous,mode:'mirror'}:
          previous.cols?resize(previous,g.members,previous.cols,previous.rows):physical(g.members);
        namesUI();controls(true);
        document.getElementById('mode-'+g.id)?.focus();
      };
      mode.id='mode-'+g.id;label.append(mode);line.append(label);editor.append(legend,nameBox,line);
      if(mode.value==='mirror'){
        const note=tag('p','このグループの全台が、同じ映像の全体を表示します。');note.className='groupHelp';
        editor.append(note);dest.append(editor);continue;
      }
      const cfg=capture(g);
      const dimension=(what,key)=>{
        const l=tag('label',what), pick=tag('select');pick.dataset.edit='1';
        pick.id=key+'-'+g.id;pick.setAttribute('aria-label',title(g.id)+'の'+what);
        for(let n=1;n<=8;n++)pick.add(new Option(n,n,false,n===cfg[key]));
        pick.onchange=()=>{
          const cols=key==='cols'?Number(pick.value):cfg.cols, rows=key==='rows'?Number(pick.value):cfg.rows;
          if(cols*rows<g.members.length){
            pick.value=cfg[key];say('layoutMsg',g.name+'：選んだ台数を置ける行数と列数にしてください。',true);return;
          }
          configs[g.id]=resize(cfg,g.members,cols,rows);
          namesUI();controls(true);document.getElementById(pick.id)?.focus();
        };
        l.append(pick);return l;
      };
      line.append(dimension('列数','cols'),dimension('行数','rows'));
      const grid=tag('div');grid.className='slots';grid.style.gridTemplateColumns='repeat('+cfg.cols+', minmax(0, 1fr))';
      grid.setAttribute('aria-label',title(g.id)+'の表示位置');
      for(let i=0;i<cfg.cols*cfg.rows;i++){
        const col=i%cfg.cols,row=Math.floor(i/cfg.cols), at=cfg.tiles.find(t=>t.col===col&&t.row===row);
        const l=tag('label',(row+1)+'行 '+(col+1)+'列'), pick=tag('select');l.className='slot';
        pick.dataset.edit='1';pick.id='slot-'+g.id+'-'+i;
        pick.setAttribute('aria-label',title(g.id)+'の'+(row+1)+'行'+(col+1)+'列');
        pick.append(new Option('空き',''),...g.members.map(id=>new Option(id,id)));
        pick.value=at?.id||'';if(!at)pick.className='slotEmpty';
        pick.onchange=()=>{
          const next=pick.value, from=cfg.tiles.find(t=>t.id===next);
          const tiles=cfg.tiles.filter(t=>t!==at&&t!==from);
          if(next)tiles.push({id:next,col,row});
          if(at&&from)tiles.push({id:at.id,col:from.col,row:from.row});
          configs[g.id]={...cfg,mode:'tiles',tiles};
          namesUI();controls(true);document.getElementById(pick.id)?.focus();
        };
        l.append(pick);grid.append(l);
      }
      const note=tag('p','配置済みの筐体を選ぶと、2台の位置が入れ替わります。空きマスに映る筐体はありません。');note.className='groupHelp';
      const missing=g.members.filter(id=>!cfg.tiles.some(t=>t.id===id));
      editor.append(grid,note);
      if(missing.length){
        editor.append(tag('p','未配置：'+missing.join('・')));
        const fill=tag('button','未配置の筐体を空きマスに置く');fill.type='button';fill.dataset.edit='1';
        fill.onclick=()=>{configs[g.id]=resize(cfg,g.members,cfg.cols,cfg.rows);namesUI();controls(true);document.getElementById('mode-'+g.id)?.focus();};
        editor.append(fill);
      }
      dest.append(editor);
    }
  }
  function render(){
    const target=$('target'),prev=target.value;
    keys=db.cabinets.map((_,i)=>'g'+(i+1));
    picks={};names={};configs={};
    for(const g of db.layout.groups){
      names[g.id]=g.name;g.members.forEach(id=>picks[id]=g.id);
      if(g.mode==='mirror')configs[g.id]={mode:'mirror'};
      else if(g.mode==='tiles')configs[g.id]={mode:'tiles',cols:g.cols,rows:g.rows,tiles:g.tiles.map(t=>({...t}))};
    }
    const grid=$('grid');grid.replaceChildren();
    for(const c of [...db.cabinets].sort((a,b)=>a.row-b.row||a.col-b.col)){
      const label=tag('label'), select=tag('select');
      label.className='unit';label.dataset.g=picks[c.id]||'';
      label.append(tag('strong',c.id),tag('small','設置位置 '+(c.row+1)+'行 '+(c.col+1)+'列'));
      select.setAttribute('aria-label',c.id+' のグループ'); select.dataset.edit='1';
      select.append(new Option('共通映像のみ',''),...keys.map(id=>new Option(title(id),id)));
      select.value=picks[c.id]||'';
      select.onchange=()=>{
        const old=picks[c.id];picks[c.id]=select.value;label.dataset.g=select.value;
        if(old)syncMembers(old,false);if(select.value)syncMembers(select.value,true);
        namesUI();controls(true);
      };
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
      const activeShape=shape(a);
      const activeMode=activeShape?.mode==='mirror'?'各台に全画面':activeShape?activeShape.cols+'列 × '+activeShape.rows+'行':'';
      const desc=tag('p',[a.nameOnDisk||'映像ID '+a.sha256.slice(0,12),(a.durationMs/1000).toFixed(1)+'秒','rev'+a.revision,activeMode,a.members.join('・')].filter(Boolean).join(' / '));
      const positions=a.mode==='tiles'&&activeShape?
        tag('p',activeShape.tiles.map(t=>t.id+'：'+(t.row+1)+'行'+(t.col+1)+'列').join('、')):null;
      const line=tag('div');line.className='line';const play=tag('button','登録した映像を見る'), reset=tag('button','このグループを共通映像に戻す');
      reset.dataset.reset='1';reset.onclick=()=>revert(a);play.onclick=()=>watch(a,card,play);
      line.append(play,reset);card.append(h,desc);if(positions)card.append(positions);card.append(line);root.append(card);
    }
    const inactive=id=>!active.some(g=>g.members.includes(id));
    const common=(db.commonMembers||db.cabinets.map(c=>c.id)).filter(inactive);
    const spare=db.cabinets.filter(c=>c.additional&&inactive(c.id)).map(c=>c.id);
    if(spare.length)root.append(tag('p','配信未割り当ての追加枠：'+spare.join('・')));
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
    const src=chosen.still?chosen.bitmap:video, fit=$('fit').value;
    const cols=s.mode==='mirror'?Math.min(2,s.tiles.length):s.cols;
    const rows=s.mode==='mirror'?Math.ceil(s.tiles.length/cols):s.rows;
    const w=cols*480,h=rows*600;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const g=canvas.getContext('2d');
    if(s.mode==='tiles')draw(g,src,w,h,s,fit);
    else{
      g.fillStyle='#211b31';g.fillRect(0,0,w,h);
      s.tiles.forEach((_,i)=>{g.save();g.translate(i%cols*480,Math.floor(i/cols)*600);draw(g,src,480,600,s,fit);g.restore();});
    }
    const map=s.mode==='mirror'?s.tiles.map((t,i)=>({...t,col:i%cols,row:Math.floor(i/cols)})):s.tiles;
    g.save();g.font='bold 36px system-ui';g.textBaseline='top';
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      const tile=map.find(t=>t.col===c&&t.row===r), x=c*480,y=r*600;
      if(!tile){g.fillStyle='rgba(25,17,40,.85)';g.fillRect(x,y,480,600);}
      const label=tile?.id||'空き';
      g.fillStyle='rgba(0,0,0,.78)';g.fillRect(x+12,y+12,g.measureText(label).width+24,54);
      g.fillStyle='#fff';g.fillText(label,x+24,y+21);
      g.strokeStyle='#fff';g.lineWidth=3;g.setLineDash([12,10]);g.strokeRect(x,y,480,600);
    }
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
    if(!confirm(group.name+'（'+group.members.join('・')+'）だけの待機映像を、'+(s.mode==='mirror'?'全画面表示':'分割連屏')+'で変更しますか？'))return;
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
