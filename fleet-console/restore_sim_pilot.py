#!/usr/bin/env python3
"""Render the owned Sim Game Edition styles and machine art with pilot-only data."""
import argparse,base64,gzip,html,json,re,subprocess,hashlib
from pathlib import Path
AP=argparse.ArgumentParser()
AP.add_argument('--base',default='c5e0b01ac8b2e2ad20d54b23e03924c730c7a223')
AP.add_argument('--out',type=Path,default=Path('worker/assets/__fleet_pages'))
a=AP.parse_args()
root=Path(__file__).resolve().parent
def get(s,key):
 return json.loads(re.search(r'<script type="__bundler/'+key+r'">\s*([\s\S]+?)\s*</script>',s)[1])
def unpack(v):
 b=base64.b64decode(v['data'],validate=True)
 return gzip.decompress(b) if v.get('compressed') else b
fonts={}
def original(path):
 s=subprocess.check_output(['git','show',a.base+':worker/assets/__fleet_pages/'+path],text=True)
 inner=unpack(next(iter(get(s,'manifest').values()))).decode()
 manifest=get(inner,'manifest')
 t=get(inner,'template')
 st='\n'.join(re.findall(r'<style[^>]*>([\s\S]*?)</style>',t))
 def f(m):
  fnt=manifest[m[1]]
  assert 'woff' in fnt['mime']
  b=unpack(fnt); ident=hashlib.sha256(b).hexdigest()[:12]
  fonts[ident]='data:font/woff2;base64,'+base64.b64encode(b).decode()
  return 'url("__FLEET_FONT_'+ident+'__")'
 st=re.sub(r'url\("([0-9a-f-]{36})"\)',f,st)
 assert not re.search(r"""(?i)url\(\s*["']?(?:https?://|//)|@import""", st)
 return t,st

def scriptsrc(file):
 return (root/file).read_text().replace('__FLEET_MODE__','worker').replace('__FLEET_LAN_DEFAULT__','').replace('__FLEET_DEVICE_LABEL__','既存の試験機')
child=scriptsrc('child.js');broker=scriptsrc('parent.js')
for script in (child,broker):
 assert '</script' not in script.lower()
extra='''body{margin:0}.root{width:100%!important;min-height:100vh!important;height:auto!important;overflow:visible!important}.fl-pilot-metrics{display:flex;flex-wrap:wrap;gap:7px}.fl-pilot-led{background:#22192c;color:#ffd46a;letter-spacing:.13em;border:2px solid #1e1b3a;border-radius:9px;padding:.2em .4em;font:800 1.15em ui-monospace,monospace;font-variant-numeric:tabular-nums}.fl-pilot-panel{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:14px;flex:1 1 235px;min-width:0}.fl-pilot-primary{flex:999 1 400px}.fl-pilot-mc{margin:0 auto;width:min(100%,160px);min-height:115px}.fl-pilot-h{font-size:1.28em;margin:0}.fl-pilot-list{margin:0;padding:0;list-style:none}.fl-pilot-list li{padding:7px 0;display:flex;gap:10px;flex-wrap:wrap}.fl-pilot-root-info{font-weight:800;font-size:12px}.fl-pilot-swatch{width:14px;height:14px;border-radius:5px;border:2px solid #1e1b3a;background:#ffce3a}.fl-pilot-board .lot{min-height:150px}.fl-pilot-board .pave{justify-content:center}.fl-pilot-dock a{text-decoration:none;color:white;font-weight:800;font-size:13px;padding:5px;border-radius:8px;white-space:nowrap}.fl-pilot-dock{margin-top:9px;display:flex;flex-wrap:wrap;gap:8px;padding:10px;background:#1e1b3a;border-radius:18px;width:fit-content;max-width:100%}.fl-pilot-dock a[aria-current]{color:#1e1b3a;background:#ffce3a}.fl-pilot-dock a:focus-visible{outline:2px solid #8ad4eb}.fl-pilot-view{padding:8px clamp(10px,3vw,20px) 18px;display:flex;flex-wrap:wrap;gap:14px;align-items:stretch}.fl-pilot-chip{font-weight:800;padding:.22em .58em;border:2px solid #1e1b3a;border-radius:999px}.fl-pilot-cardtext{font-weight:800;white-space:normal}.fl-pilot-screen{background:#28223e;color:#fff;min-height:85px;padding:10px;border-radius:12px;display:grid;place-items:center;width:100%;text-align:center;border:2px solid #1e1b3a}.fl-pilot-preview-label{font-weight:800;padding:8px;border:2px solid #1e1b3a;border-radius:12px;background:#ffce3a}.fl-pilot-view[aria-label="機体一覧"] .fl-pilot-panel{min-height:170px}'''
pages={'home':'ホーム','inventory':'在庫・補充','sales':'売上・取引履歴','reconciliation':'精算・突合','devices':'機体台帳','media':'映像コンテンツ・配信','upload':'映像の登録'}
navlabels={'home':'ホーム','inventory':'在庫・補充','sales':'売上','reconciliation':'照合','devices':'機体','media':'配信素材','upload':'アップロード'}
live_routes={'home','inventory','sales','devices'}

def h(s):
 return html.escape(s,quote=True)
def panel(title,body,wide=False):
 return '<section class="pn fl-pilot-panel'+(' fl-pilot-primary' if wide else '')+'"><h2 class="disp fl-pilot-h">'+h(title)+'</h2>'+body+'</section>'
def pill(label,field,color):
 return '<div class="pill rt" style="background:white"><span class="pill-ic rt-d" style="background:'+color+'"><span aria-hidden="true">◆</span></span><div><div class="pill-lb rt-l">'+h(label)+'</div><div class="pill-v rt-v" data-live="'+field+'">—</div></div></div>'
def facts(spec):
 return '<ul class="fl-pilot-list">'+''.join('<li><strong>'+h(label)+'</strong> <span'+(' data-live="'+field+'">—' if field else '>'+h(fixed))+'</span></li>' for label,field,fixed in spec)+'</ul>'
def recent():
 return '<ul class="scroll fl-pilot-list" id="pilot-live-events"><li>実機データ待ち</li></ul>'
def cab(t):
 m=re.search(r'<span class="mu"><span class="mu-top">[^\n]+?</span></span>\s*\n',t)
 assert m,'Source cabinet skeleton not found'
 art=m[0].strip()
 for k,v in {'color':'#FF6257','d0':'transparent','d1':'transparent','d2':'transparent'}.items():
  art=art.replace('{{m.'+k+'}}',v)
 art=re.sub(r'\{\{wz\.color\}\}', '#FF6257', art)
 art=re.sub(r'\{\{(?:wz\.dot[0-2]|m\.dot)\}\}', 'transparent', art)
 assert '{{' not in art and 'mu-led' in art and 'mu-knob' in art
 return '<div class="board fl-pilot-board"><div class="lot"><div class="shop"><div class="awn" style="background:repeating-linear-gradient(90deg,#FF6257 0 13px,#fff 13px 26px)"></div><div class="shop-row"><span class="shop-n">M-01 試験機</span><span class="shop-y" data-live="status">—</span></div></div><div class="garden" aria-hidden="true"><span class="tree" style="left:8%;top:6px"></span><span class="tree" style="right:10%;top:18px"></span></div><div class="pave"><button type="button" id="pilot-open" class="mc fl-pilot-mc s-off" aria-label="M-01 機体詳細"><span class="mc-body" aria-hidden="true"><span class="mc-bob">'+art+'</span></span><span class="mc-id">M-01</span><span class="fl-pilot-led" data-live="led" aria-label="WEB100の4桁LED">————</span></button></div></div></div>'
def decor(tag):
 return '<div class="fl-pilot-metrics"><span class="fl-pilot-chip" data-live="status">接続確認中</span><span class="fl-pilot-chip">'+h(tag)+'</span></div>'
def bypage(page,t):
 p=panel
 if page=='home':
  return p('対応が必要です',decor('試験運用 · 1台')+'<p data-live="reason">実機からの応答を待っています。</p>')+p('機体一覧',cab(t),True)+p('直近のイベント',recent())
 if page=='devices':
  return p('登録機体',decor('M-01のみ')+'<p>新規機体の登録や割り当ては非対応。</p>')+p('機体台帳',cab(t),True)+p('M-01 接続・設定',facts([('WEB100の4桁LED','led',''),('ファームウェア','fw',''),('ETVへの自動キー送信','auto',''),('最終受信','time','')])+'<p>操作はM-01の機体カードから。</p>')
 if page=='inventory':
  return p('対象機体','<b>M-01 試験機</b>'+decor('WEB100 · 1レーン'))+p('管理在庫',facts([('ESP管理在庫','stock',''),('在庫の確認状態','counted',''),('最終受信','time','')])+'<p>管理在庫、WEB100 A007、棚にある実数は別です。</p><button class="bt" type="button" id="pilot-open">実機の在庫・操作</button>',True)+p('補充', '<p>補充・在庫の操作は接続方式によって異なります。機体詳細で使える操作と状態を確認できます。</p>')
 if page=='sales':
  return p('売上',facts([('ESPの累計販売数','sold',''),('売上金額','','未連携'),('最終受信','time','')])+'<p>販売数から金額を推定しません。</p>',True)+p('取引履歴','<p>決済別の取引明細は未連携です。架空の明細は表示しません。</p>')
 if page=='reconciliation':
  return p('テナント別の月次精算','<p>登録対象：試験機 M-01</p>')+p('突合結果','<p>決済明細が未連携のため、照合はまだできません。</p>',True)+p('精算書','<p>発行なし</p>')
 if page=='media':
  return p('コンテンツ','<p>登録済み素材はありません。</p>')+p('連結配置（表示レイアウト）','<div class="fl-pilot-screen">M-01 · 未配信</div>',True)+p('配信の指示','<p>動画配信と連屏は未接続です。</p>')
 if page=='upload':
  return p('動画','<p>アップロード未対応。ファイルは送信されません。</p>')+p('切り抜き','<div class="fl-pilot-screen">素材未登録</div>',True)+p('表示する台','<p>M-01 試験機</p><p>登録・変換・配信は未接続。</p>')
 raise AssertionError(page)

bind=r"""(()=>{
 const f=k=>Array.from(document.querySelectorAll('[data-live="'+k+'"]'));
 const value=(k,v)=>f(k).forEach(el=>{const x=v??(k==='led'?'————':'—');if(el.textContent!==String(x))el.textContent=x;});
 const clock=t=>Number.isFinite(t)?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(t)+' JST':null;
 function update(s){
  const up=s?.status==='online',num=(n,u)=>up&&Number.isInteger(n)?n+' '+u:null;
  value('up',up?'1 / 1台':null); value('stock',num(s?.stock,'個')); value('sold',num(s?.sold,'件'));
  const led=up&&s?.valid&&typeof s.led==='string'&&s.led.length===4?s.led:null;
  value('led',led);value('time',up?clock(s.lastAt):null);value('fw',up?s.fw:null);
  value('auto',up&&typeof s.hidAuto==='boolean'?(s.hidAuto?'ON':'OFF'):null);
  value('counted',up&&typeof s.counted==='boolean'?(s.counted?'確認済み':'未確認'):null);
  value('status',up?'接続中':s?.status==='auth'?'認証エラー':s?.status==='setup'?'接続設定が必要':'オフライン');
  value('reason',s?.reason||'実機データ待ち');value('review',up?(s.audit||s.reconcile?'要照合':'—'):null);
  const card=document.getElementById('pilot-open');
  if(card?.classList.contains('mc')){card.classList.toggle('s-off',!up);card.classList.toggle('s-ok',!!up);}
  const list=document.getElementById('pilot-live-events');
  if(list){
   const rows=(s?.events||[]).slice(0,7).map(e=>[clock(e.time),e.name,e.detail].filter(Boolean).join(' · '));
   if(!rows.length)rows.push(s?.eventError?'操作記録を取得できません。':'取得できた操作記録はありません。');
   list.replaceChildren(...rows.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
  }
 }
 function init(){
  window.__fleetLive.subscribe(update);
  document.getElementById('pilot-open')?.addEventListener('click',window.__fleetLive.open);
 }
 if(window.__fleetLive)init();else addEventListener('fleet-live-ready',init,{once:true});
})();"""

a.out.mkdir(parents=True,exist_ok=True)
for page,title in pages.items():
 for mobile in ([False,True] if page!='upload' else [False]):
  file=page+('.mobile' if mobile else '')+'.html'
  tpl,css=original(file)
  head='<header style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:14px 20px 6px"><div style="display:flex;align-items:center;gap:10px;margin-right:auto"><span class="logo" aria-hidden="true"></span><div><span class="disp" style="font-size:21px">FLEET CONSOLE</span><br><span class="fl-pilot-root-info">Sim Game Edition · 実機 M-01</span></div></div>'
  if page in live_routes:
   metriclist={'home':[('累計販売数','sold','#FFCE3A'),('稼働中','up','#37D3A4'),('管理在庫','stock','#FFA23A'),('要確認','review','#FF6257')],'inventory':[('管理在庫','stock','#FFA23A')],'sales':[('取引件数（端末累計）','sold','#FFCE3A')],'devices':[('接続状態','status','#37D3A4'),('ETVへの自動キー送信','auto','#A98BFF')]}[page]
   head+='<div class="fl-pilot-metrics">'+''.join(pill(*x) for x in metriclist)+'</div>'
  head+='</header>'
  nav='<nav class="fl-pilot-dock" aria-label="Sim Game Edition の画面切替">'+''.join('<a href="/console/'+k+('?view=mobile' if mobile and k!='upload' else '')+'" data-fleet-nav="'+k+'"'+(' aria-current="page"' if k==page else '')+'>'+h(v)+'</a>' for k,v in navlabels.items())+'</nav>'
  navjs="""document.addEventListener('click',e=>{const a=e.target.closest('[data-fleet-nav]');if(!a)return;e.preventDefault();window.parent.postMessage({type:'fleet-ui-navigation',page:a.dataset.fleetNav},'*');});"""
  content=bypage(page,tpl)
  note='<!-- Fonts exported with original design; font files from Google Fonts, unchanged; their original licenses apply. -->'
  inner=f'<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{h(title)}</title>{note}<style>{css}{extra}</style></head><body data-page="{page}"><div class="root fx-off" style="min-height:100vh;background-color:#8AD4EB;background-image:radial-gradient(rgba(255,255,255,.5) 2px,transparent 2.6px);background-size:26px 26px">{head}<h1 class="disp" style="font-size:18px;margin:10px 20px 0">{h(title)}</h1><main class="fl-pilot-view" aria-label="{h(title)}">{content}</main><footer style="padding:0 16px 12px">{nav}</footer></div>'
  inner+=f'<script>{navjs}</script>'
  if page in live_routes:inner+=f'<script>{child}</script><script>{bind}</script>'
  inner+='</body></html>'
  assert '{{' not in inner and not re.search(r'\bM-(?!01)\d\d\b|テスト取引|みなとカプセル商会',inner),file
  parentnav="""window.addEventListener('message',e=>{if(e.source!==document.getElementById('fleet-home')?.contentWindow||e.data?.type!=='fleet-ui-navigation')return;window.parent.postMessage({type:'fleet-ui-navigation',page:e.data.page},'*');});"""
  outer=f'<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{h(title)} | Fleet Console</title><style>html,body{{height:100%;margin:0}}iframe{{display:block;width:100%;height:100%;border:0}}</style></head><body><iframe id="fleet-home" title="{h(title)}" srcdoc="{h(inner)}"></iframe><script>{parentnav}</script>'
  if page in live_routes:outer+=f'<script>{broker}</script>'
  outer+='</body></html>'
  (a.out/file).write_text(outer,encoding='utf-8')
(a.out/'sim-fonts.json').write_text(json.dumps(fonts,separators=(',',':')),encoding='utf-8')
print(f'13 owned design variants; {len(fonts)} shared local font files')
