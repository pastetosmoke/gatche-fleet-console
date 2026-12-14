import argparse,base64,gzip,hashlib,json,os,pathlib,re,uuid
from html.parser import HTMLParser
ROOT=pathlib.Path(__file__).resolve().parent
GUIDS={
 0:'9eddd442-dc38-420c-bd77-e948a0c55d30',
 1:'eb609934-e8a7-4edc-b25a-529f6a169d68',
 7:'1645cdc0-64f4-40b2-8c34-3adbcd0348e7',
}
IDS={0:'fleet-home',1:'fleet-stock',7:'fleet-mobile'}
EXPECTED='1930eaf5330b1105c2387f5768aca0106de69b4500abe484653fb7fba21d2bae'
OPEN='<script>'
CLOSE='</script>'
AP=argparse.ArgumentParser()
AP.add_argument('--source',type=pathlib.Path,required=True)
AP.add_argument('--output',type=pathlib.Path,required=True)
AP.add_argument('--mode',choices=('lan','worker'),default='lan')
AP.add_argument('--lan-host',default='')
AP.add_argument('--display-name',default='実機')
AP.add_argument('--verify-original',action='store_true')
args=AP.parse_args()
if args.mode=='worker' and args.lan_host:AP.error('Worker must not carry a LAN host')
if args.lan_host and not re.fullmatch(r'http://(?:[0-9]{1,3}\.){3}[0-9]{1,3}:8080',args.lan_host):AP.error('Invalid LAN host')
if any(x in args.display_name for x in "<>'\\\n\r") or len(args.display_name)>45:AP.error('Invalid display name')
src=args.source.resolve(strict=True);out=args.output.absolute()
if src==out.resolve() or out.exists() or out.is_symlink():AP.error('Original and existing output are never overwritten')
if args.source.is_symlink():AP.error('Original is a symlink')
raw=src.read_bytes()
if args.verify_original and hashlib.sha256(raw).hexdigest()!=EXPECTED:AP.error('Original did not match the previously inspected file')
def find(s,k):
 pat=r'<script type="__bundler/'+k+r'">\s*([\s\S]*?)\s*</script>'
 hits=list(re.finditer(pat,s))
 if len(hits)!=1:raise ValueError('Expected one '+k)
 return hits[0]
def get(s,k):return json.loads(find(s,k)[1])
def packed(data):
 return json.dumps(data,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c')
def put(s,k,data):
 m=find(s,k);return s[:m.start(1)]+packed(data)+s[m.end(1):]
def once(s,old,new,label):
 if s.count(old)!=1:raise ValueError('Expected exact one '+label+': '+str(s.count(old)))
 return s.replace(old,new,1)
def htmladd(s,content):
 return once(s,'</body></html>',content+'\n</body></html>','template closing')
def insert_inner(a,ni,js):
 t=get(a,'template')
 original=t
 if ni in (0,7):
  m=re.search(r'<script type="text/x-dc"[^>]*>([\s\S]*?)</script>',t)
  if not m: raise ValueError('DCLogic not found')
  d=m[1]
  d,n=re.subn(r"mk\('M-01', 0, '#FF6257', \[\[0, 22\], \[1, 17\], \[2, 25\], \[5, 12\]\], 6900, 21\)", "mk('M-01', 0, '#FF6257', [[0, 0]], 0, 0, {liveSlot:true,offline:true})",d)
  if n!=1:raise ValueError('Expected original M-01 exactly once')
  d,n=re.subn(r"^ *\{ t: 'fill', mid: 'M-01'.*?\},\r?\n",'',d,flags=re.M)
  if ni==0 and n!=1:raise ValueError('Expected one fake M-01 event')
  d=once(d,'    this.state = this.seed();','    this.state = Object.assign(this.seed(), {live:null});','live seed')
  d=once(d,'  componentDidMount() {', '''  componentDidMount() {
    const connectLive = () => {
      if (!this._fleetUnsub && window.__fleetLive) {
        this._fleetUnsub = window.__fleetLive.subscribe((live) => this.setState({live}));
      }
    };
    if (window.__fleetLive) connectLive();
    else window.addEventListener('fleet-live-ready', connectLive, {once:true});''','mount')
  d=once(d,'  componentWillUnmount() {','  componentWillUnmount() {\n    if (this._fleetUnsub) this._fleetUnsub();','unmount')
  d=once(d,'if (m.offline || m.err || m.payStop || m.test) return;', 'if (m.liveSlot || m.offline || m.err || m.payStop || m.test) return;', 'simulation exclusion')
  d=once(d,'  open(i, lane) {','  open(i, lane) {\n    if (i === 0) { if (window.__fleetLive) window.__fleetLive.open(); return; }','live control dialog')
  d=once(d,'    const q = (S.q || \'\').trim().toLowerCase();' if ni==0 else "    const BADGE = { ok: '', low: '!', gap: '欠', err: '×', off: '?', pause: 'Ⅱ', test: 'T' };",
   ('    const q = (S.q || \'\').trim().toLowerCase();' if ni==0 else "    const BADGE = { ok: '', low: '!', gap: '欠', err: '×', off: '?', pause: 'Ⅱ', test: 'T' };")+
   "\n    const live = S.live;\n    const isOnline = live && live.status === 'online';", 'render binding')
  d=once(d,'      const st = stOf(m);',"      const st = m.liveSlot ? (!isOnline ? 'off' : live.sale === 'failed' || live.audit || live.reconcile ? 'err' : live.gate === false ? 'pause' : 'ok') : stOf(m);",'live card status')
  d=once(d,"        id: m.id, si: m.st, st: st, color: m.color,","""        id: m.liveSlot ? 'M-01 実機' : m.id, si: m.st, st: st, color: m.color,
        liveSummary: m.liveSlot ? (isOnline ? '在庫 ' + (live.stock ?? '—') + ' / 販売 ' + (live.sold ?? '—') + ' · LED ' + (live.led ?? '—') : 'データなし / オフライン') : '',""",'live card data')
  if ni==0:
   d=once(d,"|| store.n.toLowerCase().indexOf(q) >= 0)","|| store.n.toLowerCase().indexOf(q) >= 0 || (m.liveSlot && '実機 1レーン'.includes(q)))",'search')
  t=t[:m.start(1)]+d+t[m.end(1):]
  t=once(t,'<span class="mc-id">{{m.id}}</span>','<span class="mc-id">{{m.id}}</span><span class="fl-live-mc">{{m.liveSummary}}</span>','card label')
  t=re.sub(r'(今日の売上|本日の売上)(?![（(])',r'\1（シミュレーション11台）',t,count=1)
 elif ni==1:
  t=once(t,'<body>', '<body>\n<div class="fl-inventory-shortcut"><span id="fleet-inventory-values">M-01 実機（1レーン） · データなし</span><button type="button" class="fl-button fl-action" id="fleet-inventory-open">実機の在庫・操作</button></div>', 'inventory link')
 t=htmladd(t,OPEN+js+CLOSE)
 if t==original:raise ValueError('No changes')
 return put(a,'template',t)
s=raw.decode('utf-8-sig')
mf=get(s,'manifest');order=get(s,'page_order');t=get(s,'template')
if len(order)!=13 or set(order)!=set(mf):raise ValueError('Unexpected number or order of boards')
base={k:dict(v) for k,v in mf.items()}
broker=(ROOT/'parent.js').read_text(encoding='utf-8').replace('__FLEET_MODE__',args.mode).replace('__FLEET_LAN_DEFAULT__',args.lan_host)
panel=(ROOT/'child.js').read_text(encoding='utf-8').replace('__FLEET_DEVICE_LABEL__',args.display_name)
for ni,g in GUIDS.items():
 if order[ni]!=g:raise ValueError('Wrong screen identity')
 asset=mf[g]
 if asset.get('mime')!='text/html' or asset.get('compressed') is not True:raise ValueError('Unexpected MIME or encoding')
 b=gzip.decompress(base64.b64decode(asset['data'],validate=True)).decode('utf-8')
 b=insert_inner(b,ni,panel)
 asset['data']=base64.b64encode(gzip.compress(b.encode('utf-8'),mtime=0)).decode('ascii')
 t=once(t,'<iframe src="about:blank#'+g+'"','<iframe id="'+IDS[ni]+'" src="about:blank#'+g+'"','frame ID')
t=htmladd(t,OPEN+broker+CLOSE)
s=put(put(s,'template',t),'manifest',mf)
if sum(mf[k]!=base[k] for k in base)!=3:raise ValueError('Expected only three edited screens')
if args.mode=='worker' and args.lan_host:raise ValueError('Sensitive device ID in Worker view')
out.parent.mkdir(parents=True,exist_ok=True)
with out.open('xb') as f:f.write(s.encode('utf-8'))
print(json.dumps({'filename':out.name,'modified_screens':[1,2,8],'unchanged_screens':10,'source_sha256':hashlib.sha256(raw).hexdigest(),'output_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size,'mode':args.mode},ensure_ascii=True))
