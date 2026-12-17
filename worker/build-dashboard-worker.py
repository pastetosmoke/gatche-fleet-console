#!/usr/bin/env python3
"""Pack vetted Fleet Console assets into a single Worker module for Dashboard upload."""
from pathlib import Path
import argparse, gzip, base64, json, re
p=argparse.ArgumentParser()
p.add_argument('worker_dir',type=Path)
p.add_argument('output',type=Path)
a=p.parse_args()
s=(a.worker_dir/'worker.js').read_text(encoding='utf-8')
assetdir=a.worker_dir/'assets'/'__fleet_pages'
pages={x.name for x in assetdir.glob('*.html')}
names={f'{p}.html' for p in ['home','inventory','sales','reconciliation','devices','media','upload']}
names|={x.replace('.html','.mobile.html') for x in names if x!='upload.html'}
assert pages==names, f'Unexpected assets: {pages ^ names}'
data={}
for f in sorted(assetdir.glob('*.html')):
    content=f.read_bytes()
    assert set(re.findall(rb'\bM-\d\d\b',content))=={b'M-01'}, f'{f.name}: unexpected pilot IDs'
    data['/__fleet_pages/'+f.name]=base64.b64encode(gzip.compress(content,compresslevel=9,mtime=0)).decode('ascii')
fonts=assetdir/'sim-fonts.json'
if fonts.is_file():
    content=fonts.read_bytes()
    json.loads(content)
    data['/__fleet_pages/sim-fonts.json']=base64.b64encode(gzip.compress(content,compresslevel=9,mtime=0)).decode('ascii')
packed="""// Embedded Fleet Console assets, same authenticated /console-view/ handler and CSP.
const embeddedFleetPages = Object.freeze("""+json.dumps(data,separators=(',',':'))+""");
const embeddedFleetAssets = {fetch(request) {
  const path = new URL(request.url).pathname;
  if (!Object.hasOwn(embeddedFleetPages,path)) return new Response(null,{status:404});
  const bytes=Uint8Array.from(atob(embeddedFleetPages[path]),c=>c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
}};
"""
for before,after in (
 ("import consoleHTML from './console-html.js';",packed),
 ("import fleetHTML from './fleet-readonly-html.js';","const fleetHTML = "+json.dumps((a.worker_dir/'fleet-readonly-html.js').read_text(encoding='utf-8').split('`',1)[1].rsplit('`',1)[0],ensure_ascii=False)+";\n"),
 ("const sourceAssets=env.ASSETS;","const sourceAssets=env.ASSETS??embeddedFleetAssets;"),
 ("return env.ASSETS?fleetShell(route):html(consoleHTML);","return fleetShell(route);"),
 ("   if(!env.ASSETS)return error(404,'not_available');\n",""),
):
    assert s.count(before)==1, before
    s=s.replace(before,after)
qr=(a.worker_dir/'wall-qr.js').read_text(encoding='utf-8')
before_default,sep,default=qr.rpartition('export default ')
assert sep and re.fullmatch(r'[\w$]+\(\);\s*',default), default
qr='const wallQr=(()=>{'+before_default+'return '+default+'})();'
admin=(a.worker_dir/'wall-admin-html.js').read_text(encoding='utf-8')
s=s.replace("import wallQr from './wall-qr.js';",qr)
s=s.replace("import wallAdminHTML from './wall-admin-html.js';",'const wallAdminHTML='+json.dumps(admin.split('`',1)[1].rsplit('`',1)[0],ensure_ascii=False)+';')
a.output.write_text(s,encoding='utf-8')
