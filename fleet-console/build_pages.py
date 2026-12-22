import argparse,base64,gzip,html,json,pathlib,re,shutil,zipfile

PAGES=[
 ('home','01 ホーム'),('inventory','02 在庫・補充'),('sales','03 売上・取引履歴'),
 ('reconciliation','04 精算・突合'),('devices','05 機体台帳'),
 ('media','06 映像コンテンツ・配信'),('upload','07 映像の登録')]
ROUTE_KEYS=[p[0] for p in PAGES]
IDS={'home':'fleet-home','home.mobile':'fleet-mobile','inventory':'fleet-stock'}
A=argparse.ArgumentParser()
A.add_argument('--lan-compiled',required=True,type=pathlib.Path)
A.add_argument('--worker-compiled',required=True,type=pathlib.Path)
A.add_argument('--output',required=True,type=pathlib.Path)
v=A.parse_args()
ROOT=v.output.resolve()
if ROOT.exists():A.error('Build to a fresh destination')
ROOT.mkdir(parents=True)
def match(src,key):
 m=re.search(r'<script type="__bundler/'+key+r'">\s*([\s\S]+?)\s*</script>',src)
 if not m:raise ValueError('Missing template '+key)
 return m
def get(src,key):return json.loads(match(src,key)[1])
def put(src,key,value):
 m=match(src,key)
 txt=json.dumps(value,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c')
 return src[:m.start(1)]+txt+src[m.end(1):]
def names():
 yield from ROUTE_KEYS
 for p in ROUTE_KEYS[:-1]:yield p+'.mobile'
def pages(src):
 man=get(src,'manifest');o=get(src,'page_order')
 if len(o)!=13 or len(set(o))!=13 or set(o)!=set(man):raise ValueError('Expected 13 source pages')
 return {k:(g,man[g]) for k,g in zip(names(),o,strict=True)}
def unpack(meta):
 b=base64.b64decode(meta['data'],validate=True)
 return (gzip.decompress(b) if meta.get('compressed') else b).decode('utf-8')
def get_broker(src):
 t=get(src,'template')
 m=re.search(r'<script>([\s\S]*?gacha-fleet-live-v1[\s\S]*?)</script>',t)
 if not m:raise ValueError('No compiled broker')
 if '</script' in m[1].lower():raise ValueError('Unexpected close tag')
 return m[1]
lan=v.lan_compiled.read_text(encoding='utf-8')
work=v.worker_compiled.read_text(encoding='utf-8')
if "const MODE='lan'" not in get_broker(lan) or "const MODE='worker'" not in get_broker(work):raise ValueError('Mode mismatch')
lanpaths=ROOT/'lan'/'pages'
lanpaths.mkdir(parents=True)
for k,(g,meta) in pages(lan).items(): (lanpaths/(k+'.html')).write_text(unpack(meta),encoding='utf-8',newline='\n')
nav=''.join('<a href="#'+k+'" data-page="'+k+'">'+html.escape(title)+'</a>' for k,title in PAGES)
localbase='''<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fleet Console | LAN</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f4ef;color:#1e1d29;font:14px system-ui,sans-serif}
header{padding:10px 14px 8px;background:#fffdfa;border-bottom:2px solid #252337;display:flex;align-items:center;justify-content:space-between;gap:8px}
header strong{font-size:clamp(17px,3vw,23px)} header span{border:1px solid #252337;border-radius:20px;background:#ffdf70;font-size:11px;padding:3px 8px;font-weight:bold}
nav{display:flex;gap:6px;padding:8px 12px;overflow:auto;background:#eee9f9;border-bottom:1px solid #d8d2e8}
nav a{white-space:nowrap;font-size:12px;font-weight:700;text-decoration:none;color:#222037;background:white;border:1px solid #c1bacf;border-radius:8px;padding:6px 8px}
nav a[aria-current]{color:white;background:#29253e;border-color:#29253e}
#frame-slot iframe{display:block;width:100%;height:max(420px,calc(100dvh - 102px));border:0;background:#f5f4ef}
</style></head>
<body><header><strong>Fleet Console <small>LAN</small></strong><span>試験管理者 · 店舗権限未実装</span></header>
<nav aria-label="Fleet Console のページ">__NAV__</nav>
<div id="frame-slot"></div>
<script>
(() => {
 const routes=__ROUTES__, labels=__LABELS__;
 const liveIds={home:'fleet-home','home.mobile':'fleet-mobile',inventory:'fleet-stock'};
 const mq=matchMedia('(max-width: 700px)');
 function show(){
   const key=location.hash.slice(1), page=routes.includes(key)?key:'home';
   const variant=mq.matches&&page!=='upload'?page+'.mobile':page;
   for(const el of document.querySelectorAll('nav a[data-page]')){
     if(el.dataset.page===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
   }
   const slot=document.getElementById('frame-slot');
   if(slot.firstChild?.dataset.variant===variant)return;
   document.title='Fleet Console | '+labels[page];
   const f=document.createElement('iframe');f.title=labels[page];f.dataset.variant=variant;
   f.id=liveIds[variant]||'fleet-view';
   f.src='pages/'+variant+'.html';slot.replaceChildren(f);
   f.addEventListener('load',()=>window.__fleetRouteReady?.());
 }
 addEventListener('hashchange',show);mq.addEventListener('change',show);show();
})();
</script>
<script>__BROKER__</script>
</body></html>
'''
local=localbase.replace('__NAV__',nav).replace('__ROUTES__',json.dumps(ROUTE_KEYS)).replace('__LABELS__',json.dumps(dict(PAGES),ensure_ascii=False)).replace('__BROKER__',get_broker(lan))
(ROOT/'lan'/'index.html').write_text(local,encoding='utf-8',newline='\n')
workerDir=ROOT/'worker-assets'/'__fleet_pages'
workerDir.mkdir(parents=True)
for name,(g,meta) in pages(work).items():
 label=dict(PAGES)[name.split('.')[0]]
 fid=IDS.get(name,'fleet-view')
 child='<iframe id="'+fid+'" title="'+html.escape(label,quote=True)+'" src="about:blank#'+g+'"></iframe>'
 layout='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html.escape(label)+'</title><style>html,body{margin:0;height:100%;background:#f5f4ef}iframe{display:block;border:0;width:100%;height:100%}</style></head><body>'+child
 if name in IDS:layout+='<script>'+get_broker(work)+'</script>'
 layout+='</body></html>'
 output=put(put(put(work,'manifest',{g:meta}),'page_order',[g]),'template',layout)
 if get(output,'page_order')!=[g] or len(get(output,'manifest'))!=1 or get(output,'template').count('<iframe ')!=1:raise ValueError('Expected exactly one routed screen')
 (workerDir/(name+'.html')).write_text(output,encoding='utf-8',newline='\n')
readme="""Fleet Console LAN版
====================
ZIPを展開し、index.htmlをブラウザで開きます。pages フォルダは index.html の隣に置いたままにしてください。
ナビから01ホーム〜07映像の登録へ移動できます。一度に開くのは1画面です。
M-01の詳細で、筐体と同じLANのブラウザからAndroidの接続先とAPIキーを設定します。
02在庫は実機1レーンの入口、他11台および03〜07の元デモデータは未接続です。
右上の「試験管理者」はLAN試験の表示で、店舗別ユーザー認証を実装した表示ではありません。
在庫・自動送信の変更は明示確認後のみ送ります。物理操作が必要なときは、販売中でないこととLED状態を確認してください。
"""
(ROOT/'lan'/'README.txt').write_text(readme,encoding='utf-8',newline='\n')
with zipfile.ZipFile(ROOT/'Fleet Console - Live LAN (pages).zip','x',zipfile.ZIP_DEFLATED) as z:
 for p in sorted((ROOT/'lan').rglob('*')):
  if p.is_file():z.write(p,p.relative_to(ROOT/'lan'))
print(json.dumps({'lan_pages':len(list(lanpaths.glob('*.html'))),'lan_entry':'index.html','worker_views':len(list(workerDir.glob('*.html'))),'route_count':len(PAGES)},ensure_ascii=True))
