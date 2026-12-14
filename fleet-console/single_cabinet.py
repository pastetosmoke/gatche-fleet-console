"""Render Fleet Console's live-only pages with exactly one configured cabinet slot."""
from pathlib import Path
import argparse
import html
import re

p=argparse.ArgumentParser()
p.add_argument('--mode', choices=['worker','lan'], default='worker')
p.add_argument('--out', type=Path, required=True)
a=p.parse_args()
root=Path(__file__).resolve().parent
broker=(root/'parent.js').read_text().replace('__FLEET_MODE__',a.mode).replace('__FLEET_LAN_DEFAULT__','')
child=(root/'child.js').read_text().replace('__FLEET_DEVICE_LABEL__','既存の試験機')
assert '</script' not in (broker+child).lower()
views={
 'home':('ホーム','筐体の稼働状況と直近の記録','機体を選んでLEDや操作を確認できます。'),
 'inventory':('在庫・補充','ESPの管理在庫','実在庫やWEB100のA007とは別です。補充時は現場で確認してください。'),
 'sales':('売上・取引履歴','試験機の販売カウントと記録','決済金額や取引明細には未連携です。販売件数はESPが取得した値です。'),
 'reconciliation':('精算・突合','精算連携なし','決済明細が未接続のため、金額や差分は表示しません。'),
 'devices':('機体台帳','登録対象：1台','既存の試験機の枠です。ほかの機体を追加したり、試験機を再登録したりしません。'),
 'media':('映像コンテンツ・配信','映像配信なし','選択対象は試験機のみ。実ファイル配信と連屏は未接続です。'),
 'upload':('映像の登録','配信先 M-01','下の欄で配置を確認できます。登録・変換・配信は未接続です。'),
}
skin="""*{box-sizing:border-box}html,body{height:100%;margin:0}body{font:15px/1.45 system-ui,sans-serif;color:#201c37;background:#f3f0f8} main{width:min(980px,100%);margin:auto;padding:clamp(10px,3vw,30px)}h1{margin:.15em 0;font-size:clamp(24px,5vw,38px);font-weight:900;letter-spacing:.02em}p{margin:.4em 0}.top,.cab,.events,.slot{background:#fffcf5;border:2px solid #25213a;border-radius:15px;box-shadow:3px 3px #25213a;margin-bottom:17px;padding:clamp(12px,3vw,22px)}.top{background:#e5ddff;display:flex;justify-content:space-between;align-items:center;gap:10px}.top small{font-weight:900;letter-spacing:.17em}.badge{font-size:.8rem;border:1px solid #25213a;background:#ffdf73;padding:.25em .55em;border-radius:99px;font-weight:800;white-space:nowrap}.badge[data-up='yes']{background:#c3f2d7}.cab h2,.events h2{font-size:1.1rem;margin:.15em 0}.sub{color:#5b536b;font-size:.86rem}.cab{display:grid;grid-template-columns:70px 1fr;gap:14px}.machine{display:grid;place-items:center;border:2px solid #25213a;background:#ffdd6e;border-radius:9px 9px 10px 10px;height:88px}.led{background:#20182a;color:#ff7263;font:bold 1rem ui-monospace,monospace;padding:.22em;border:1px solid #fff5}.tiles{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px}.tiles div{background:#faf7fd;border:1px solid #d8d0e6;border-radius:8px;padding:8px;min-width:0}.tiles b{display:block;font-size:1.1rem;overflow-wrap:anywhere}.cab button{grid-column:1/-1;width:max-content;max-width:100%;background:#ffdf73;font:800 .95rem system-ui;border:2px solid #25213a;border-radius:8px;padding:.6em .85em;color:inherit;box-shadow:2px 2px #25213a;cursor:pointer}.events ul{padding-left:1.35em;margin:.4em 0}.events li{margin:.35em 0;overflow-wrap:anywhere}.empty{color:#5b536b}.target{border:2px dashed #6d5d9a;background:#f4ebff;border-radius:9px;padding:1em;margin-top:.65em}.one{color:#655292;font-weight:800}.shell{display:block;width:100%;height:100%;border:0}@media(max-width:415px){.cab{grid-template-columns:52px 1fr;gap:8px}.machine{height:70px}.top{align-items:flex-start}.badge{white-space:normal}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}"""
watch=r"""(()=>{
const by=id=>document.getElementById(id);
function value(id,v){by(id).textContent=v??'—';}
function update(s){
 const up=s?.status==='online';
 by('fleet-one-status').dataset.up=up?'yes':'no';
 value('fleet-one-status',up?'接続中':s?.status==='auth'?'認証エラー':s?.status==='setup'?'接続設定が必要':'オフライン');
 value('fleet-one-stock',up&&Number.isInteger(s.stock)?s.stock+' 個':null);
 value('fleet-one-sold',up&&Number.isInteger(s.sold)?s.sold+' 件':null);
 value('fleet-one-led',up&&s.valid?s.led:null);
 value('fleet-one-fw',up?s.fw:null);
 value('fleet-one-auto',up&&typeof s.hidAuto==='boolean'?(s.hidAuto?'ON':'OFF'):null);
 const events=by('fleet-one-events');
 const es=(s?.events||[]).slice(0,5);
 events.replaceChildren(...(es.length?es.map(e=>{
    const li=document.createElement('li');
    const tm=e.time&&new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(e.time);
    li.textContent=[tm,e.name,e.detail].filter(Boolean).join(' · ');return li;
 }):[Object.assign(document.createElement('li'),{textContent:s?.eventError?'記録を取得できません。':'取得できた記録はありません。'})]));
}
const wire=()=>{window.__fleetLive.subscribe(update);by('fleet-one-open').addEventListener('click',window.__fleetLive.open);};
if(window.__fleetLive)wire();else addEventListener('fleet-live-ready',wire,{once:true});
})();"""
titles=('管理在庫','販売数','ファーム','自動キー')
fields=('stock','sold','fw','auto')
a.out.mkdir(parents=True,exist_ok=True)
for key,(title,desc,entry) in views.items():
 for mobile in ([False] if key=='upload' else [False,True]):
    more='<div class="target">配信先 <strong>M-01 試験機</strong><br><span class="sub">1画面 · 未配信</span></div>' if key in ('media','upload') else ''
    inside=f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>{skin}</style></head><body><main>
<section class="top"><div><small>FLEET CONSOLE</small><h1>{title}</h1><p>{desc}</p></div><span class="badge">試験運用 · 1台</span></section>
<section class="cab"><div class="machine" aria-hidden="true"><span class="led" id="fleet-one-led">—</span></div><div><span class="badge" id="fleet-one-status">接続確認中</span><h2>M-01 試験機</h2><div class="sub">WEB100 · 1レーン <span class="one">/ 試験機のみ</span></div></div><div class="tiles">{''.join(f'<div><span class="sub">{label}</span><b id="fleet-one-{field}">—</b></div>' for label,field in zip(titles,fields))}</div><button id="fleet-one-open">機体詳細・操作</button></section>
<section class="slot"><strong>{desc}</strong><p class="sub">{entry}</p>{more}</section><section class="events"><h2>直近の記録</h2><ul id="fleet-one-events"><li class="empty">取得できた記録はありません。</li></ul></section></main><script>{child}</script><script>{watch}</script></body></html>'''
    mobile_name=key+('.mobile' if mobile else '')+'.html'
    # A dedicated child document preserves the existing allowlisted message bridge.
    # Embed as srcdoc, not as a new direct asset route.
    wrapper=f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} | Fleet Console</title><style>{skin}</style></head><body><iframe class="shell" id="fleet-home" title="{title}" srcdoc="{html.escape(inside,quote=True)}"></iframe><script>{broker}</script></body></html>'''
    assert not re.search(r'\bM-(?!01)\d\d\b|seed\(|シミュレーション', wrapper)
    (a.out/mobile_name).write_text(wrapper,encoding='utf-8')
