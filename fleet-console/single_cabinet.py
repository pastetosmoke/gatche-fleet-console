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
views = {
 'home': ('ホーム','試験機の状態と最近の操作'),
 'inventory': ('在庫・補充','ESPの管理在庫を確認'),
 'sales': ('売上・取引履歴','端末の累計販売数を確認'),
 'reconciliation': ('精算・突合','決済データとの突合'),
 'devices': ('機体台帳','M-01の接続と設定を確認'),
 'media': ('映像コンテンツ・配信','配信先と配信機能の状態'),
 'upload': ('映像の登録','登録・変換・配信は未接続'),
}
live_views={'home','inventory','sales','devices'}
skin="""
*{box-sizing:border-box}html,body{height:100%;margin:0}body{font:15px/1.5 system-ui,sans-serif;color:#201c37;background:#f3f0f8}
main{width:min(1000px,100%);margin:auto;padding:clamp(12px,3.3vw,30px)}h1{font-size:clamp(25px,5vw,42px);line-height:1.15;margin:.15em 0 .28em}h2{font-size:clamp(19px,3.3vw,26px);margin:.2em 0 .38em}p{margin:.35em 0 .75em}.sub{color:#544c69}.kicker{letter-spacing:.09em;font-weight:700;font-size:12px}.top{display:flex;flex-wrap:wrap;align-items:flex-start;gap:.6em;justify-content:space-between;margin-bottom:18px}.badge{background:#e5ebd3;border-radius:20px;padding:.26em .65em;color:#34420c;display:inline-block;font-size:13px;font-weight:700}
.block{padding:clamp(15px,3vw,26px);background:#fff;border:1px solid #dcd3e8;border-radius:17px;margin-bottom:14px}.split{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:12px}.tile{background:#f2edf9;padding:15px;border-radius:11px}.label{color:#483d60;font-size:13px;font-weight:650}.metric{display:block;font-size:clamp(32px,7vw,56px);line-height:1.15;white-space:nowrap}.facts{margin:0;padding:0;list-style:none}.facts li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.25em .8em;border-bottom:1px solid #eee8f2;padding:.7em 0}.facts li:last-child{border:0}.button{cursor:pointer;border:0;border-radius:10px;padding:.62em .9em;background:#382757;color:#fff;font:inherit;font-weight:700}.button:focus-visible{outline:3px solid #644d94;outline-offset:2px}.led{font-family:ui-monospace,monospace;background:#252038;color:#f6e7aa;padding:.14em .4em;border-radius:6px;letter-spacing:.12em}.steps{padding-left:1.25em}.steps li{padding:.22em 0}
iframe.shell{display:block;width:100%;height:100%;border:0}
"""
watch=r"""(()=>{
const by=id=>document.getElementById(id);
const page=document.body.dataset.page;
const value=(id,v)=>{const e=by(id);if(e)e.textContent=v??'—';};
const units=(v,u)=>Number.isInteger(v)?v+' '+u:null;
const clock=t=>Number.isFinite(t)?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(t):null;
function update(s){
 const up=s?.status==='online';
 value('fleet-one-status',up?'接続中':s?.status==='auth'?'認証エラー':s?.status==='setup'?'接続設定が必要':'オフライン');
 value('fleet-one-status-detail',s?.reason||null);
 value('fleet-one-stock',up?units(s.stock,'個'):null);
 value('fleet-one-sold',up?units(s.sold,'件'):null);
 value('fleet-one-led',up&&s.valid?s.led:null);
 value('fleet-one-fw',up?s.fw:null);
 value('fleet-one-auto',up&&typeof s.hidAuto==='boolean'?(s.hidAuto?'ON':'OFF'):null);
 value('fleet-one-last',up?clock(s.lastAt):null);
 value('fleet-one-counted',!up||typeof s.counted!=='boolean'?null:s.counted?'確認済み':'未確認');
 const list=by('fleet-one-events');
 if(!list)return;
 const events=(s?.events||[]).slice(0,5);
 const rows=events.map(e=>{
  const item=document.createElement('li');
  item.textContent=[clock(e.time),e.name,e.detail].filter(Boolean).join(' · ');
  return item;
 });
 if(!rows.length){
   const row=document.createElement('li');
   row.textContent=s?.eventError?'操作記録を取得できません。':'取得できた操作記録はありません。';
   rows.push(row);
 }
 list.replaceChildren(...rows);
}
const wire=()=>{window.__fleetLive.subscribe(update);by('fleet-one-open')?.addEventListener('click',window.__fleetLive.open);};
if(window.__fleetLive)wire();else addEventListener('fleet-live-ready',wire,{once:true});
})();"""
stock_controls=(
 '<p class="sub">Cloudflare版は読み取り専用。現時点の在庫書き込みはLAN版から行います。</p>'
 if a.mode=='worker' else
 '<button type="button" class="button" id="fleet-one-open">機体詳細で管理在庫を変更</button>'
)
content={
 'home':'''<section class="block" aria-labelledby="home-title"><span class="badge" id="fleet-one-status">接続確認中</span><h2 id="home-title">M-01 試験機</h2><p class="sub"><span id="fleet-one-status-detail">端末の応答を待っています。</span> · WEB100の表示 <b class="led" id="fleet-one-led">—</b></p><button type="button" class="button" id="fleet-one-open">機体詳細・操作</button></section>
 <section class="block"><h2>直近の操作記録</h2><ul class="facts" id="fleet-one-events"><li>まだ取得していません。</li></ul></section>''',
 'inventory':'''<section class="block" aria-labelledby="inventory-title"><h2 id="inventory-title">M-01の管理在庫</h2><div class="split"><div class="tile"><span class="label">ESPが管理している個数</span><strong class="metric" id="fleet-one-stock">—</strong></div><div class="tile"><ul class="facts"><li>在庫の確認状態 <strong id="fleet-one-counted">—</strong></li><li>接続 <strong id="fleet-one-status">接続確認中</strong></li><li>最終データ <strong id="fleet-one-last">—</strong></li></ul></div></div><p class="sub">WEB100のA007表示や実物の個数とは別です。オフラインなら数値は出ません。</p>'''+stock_controls+'''</section>''',
 'sales':'''<section class="block" aria-labelledby="sales-title"><h2 id="sales-title">M-01の累計販売数</h2><div class="split"><div class="tile"><span class="label">ESPが数えた販売件数</span><strong class="metric" id="fleet-one-sold">—</strong></div><div class="tile"><span class="label">売上金額</span><strong>未連携</strong><p class="sub">販売件数から金額は推定しません。</p></div></div><p class="sub">端末 <strong id="fleet-one-status">接続確認中</strong> ／ 最終データ <strong id="fleet-one-last">—</strong></p></section>
 <section class="block"><h2>取引ごとの明細</h2><p>未連携。決済方法・金額・取引時刻はまだ取得していません。</p></section>''',
 'reconciliation':'''<section class="block" aria-labelledby="reconciliation-title"><span class="badge">決済未連携</span><h2 id="reconciliation-title">照合はまだできません</h2><p>筐体の販売カウントと決済明細を突き合わせる画面です。決済明細がないため、差額や精算額は表示しません。</p><ul class="facts"><li>決済側の照合データ <strong>未取得</strong></li><li>照合結果 <strong>算出なし</strong></li></ul></section>''',
 'devices':'''<section class="block" aria-labelledby="devices-title"><span class="badge" id="fleet-one-status">接続確認中</span><h2 id="devices-title">登録機体：M-01</h2><ul class="facts"><li>制御基板 <strong>WEB100 · 1レーン</strong></li><li>接続の詳細 <strong id="fleet-one-status-detail">確認中</strong></li><li>ファームウェア <strong id="fleet-one-fw">—</strong></li><li>ETV自動キー <strong id="fleet-one-auto">—</strong></li><li>最終データ <strong id="fleet-one-last">—</strong></li></ul><p><button type="button" class="button" id="fleet-one-open">機体詳細・状態更新</button></p></section>''',
 'media':'''<section class="block" aria-labelledby="media-title"><span class="badge">配信未接続</span><h2 id="media-title">配信中の素材はありません</h2><ul class="facts"><li>配信先候補 <strong>M-01 試験機</strong></li><li>映像配信・連屏 <strong>未対応</strong></li></ul><p class="sub">ここでは素材送信も筐体の変更も行いません。</p></section>''',
 'upload':'''<section class="block" aria-labelledby="upload-title"><span class="badge">アップロード未対応</span><h2 id="upload-title">映像ファイルはまだ登録できません</h2><p>試験版は登録画面の案のみ。ファイルは選択・送信されません。</p><ol class="steps"><li>今後：素材を登録</li><li>今後：プレビューを確認</li><li>今後：対象の筐体に配信</li></ol></section>''',
}
a.out.mkdir(parents=True,exist_ok=True)
for key,(title,desc) in views.items():
 for mobile in ([False] if key=='upload' else [False,True]):
    scripts=f'<script>{child}</script><script>{watch}</script>' if key in live_views else ''
    bridge=f'<script>{broker}</script>' if key in live_views else ''
    inside=f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title}</title><style>{skin}</style></head><body data-page="{key}"><main aria-label="{title}">
<section class="top"><div><div class="kicker">FLEET CONSOLE · M-01</div><h1>{title}</h1><p class="sub">{desc}</p></div><span class="badge">試験運用</span></section>{content[key]}</main>{scripts}</body></html>'''
    mobile_name=key+('.mobile' if mobile else '')+'.html'
    wrapper=f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} | Fleet Console</title><style>{skin}</style></head><body><iframe class="shell" id="fleet-home" title="{title}" srcdoc="{html.escape(inside,quote=True)}"></iframe>{bridge}</body></html>'''
    assert not re.search(r'\bM-(?!01)\d\d\b|seed\(|シミュレーション',wrapper)
    (a.out/mobile_name).write_text(wrapper,encoding='utf-8')
