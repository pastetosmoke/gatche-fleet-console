#!/usr/bin/env python3
"""Build the console screens from the owned "Fleet Console - Sim Game Edition" file.

Styles, fonts, runtime and markup stay the original's. Each screen gets the logic in
pages/*.js, and the parts that need wiring these cabinets lack are replaced or removed.
usage: build_wall4_pages.py ORIGINAL.html
"""
import base64, gzip, hashlib, json, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
outer = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig')
def block(s, key):
    m = re.search(r'<script type="__bundler/' + key + r'">\s*([\s\S]*?)\s*</script>', s)
    return json.loads(m[1]) if m else None
MAN, ORDER = block(outer, 'manifest'), block(outer, 'page_order')
NAMES = ['home', 'restock', 'ledger', 'settle', 'garage', 'media', 'upload']
ASSETS, PAGES = {}, {}

def unpack(meta):
    data = base64.b64decode(meta['data'])
    return gzip.decompress(data) if meta.get('compressed') else data

t = ''
def once(old, new, count=1):
    global t
    if t.count(old) != count:
        raise SystemExit('%s: expected %d of %r, found %d' % (current, count, old[:70], t.count(old)))
    t = t.replace(old, new)

def element(marker):
    """Start and end of the element whose opening tag contains `marker` (first hit)."""
    i = t.find(marker)
    if i < 0:
        raise SystemExit(current + ': missing ' + marker)
    start = t.rfind('<', 0, i + 1)
    tag = re.match(r'<([\w-]+)', t[start:])[1]
    depth = 0
    for m in re.compile(r'<(/?)' + tag + r'(?=[\s>])[^>]*?(/?)>').finditer(t, start):
        depth += -1 if m[1] else 0 if m[2] or tag in ('input',) else 1
        if depth <= 0:
            return start, m.end()
    raise SystemExit(current + ': unclosed ' + marker)

def swap(marker, new=''):
    global t
    a, b = element(marker)
    t = t[:a] + new + t[b:]

def inner(marker, new):
    """Replace the children of the element found by `marker`."""
    global t
    a, b = element(marker)
    open_end = t.index('>', a) + 1
    close = t.rfind('<', a, b)
    t = t[:open_end] + new + t[close:]

def parent(marker):
    """Opening-tag position of the nearest <div> that holds `marker`."""
    i = t.index(marker)
    depth = 0
    for m in reversed(list(re.finditer(r'<(/?)div(?=[\s>])[^>]*>', t[:i]))):
        if m[1]:
            depth += 1
        elif depth:
            depth -= 1
        else:
            return t[m.start():m.end()], m.start()
    raise SystemExit(current + ': no parent for ' + marker)

def drop_parent(marker):
    global t
    tag, start = parent(marker)
    depth = 0
    for m in re.compile(r'<(/?)div(?=[\s>])[^>]*>').finditer(t, start):
        depth += -1 if m[1] else 1
        if not depth:
            t = t[:start] + t[m.end():]
            return

NOTE = '<sc-if value="{{hasNote}}" hint-placeholder-val="{{ false }}"><div class="fc-note" role="status">{{note}}</div></sc-if>'
EXTRA = ('<style>.fc-note{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:80;background:#fff;border:2.5px solid #1E1B3A;'
         'box-shadow:0 4px 0 #1E1B3A;border-radius:999px;padding:8px 18px;font-weight:900;font-size:14px}.na{cursor:default}'
         '.fc-form{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end}.fc-form .fld{flex:1 1 120px;min-width:0}.fc-form .inp{width:100%}'
         '.fc-form .inp{box-sizing:border-box;min-height:42px;border:2.5px solid #1E1B3A;border-radius:12px;padding:8px 10px;font:inherit;font-weight:800;background:#fff;color:#1E1B3A}</style>')
LINKS = {'Main': '/home', 'Restock': '/restock', 'Ledger': '/ledger', 'Settle': '/settle', 'Garage': '/garage', 'Stage': '/upload'}
def field(label, attrs):
    return '<label class="fld"><span class="fld-l">%s</span><input class="inp" %s></label>' % (label, attrs)

# ---------- per screen ----------
def home():
    inner('aria-label="対応が必要です"', '''
      <div style="display: flex; align-items: center; gap: 8px"><span class="disp" style="font-size: 19px">対応が必要です</span><span class="sub">{{taskCount}}件</span></div>
      <div class="scroll" style="flex: 1; display: flex; flex-direction: column; gap: 10px; min-height: 0; padding: 2px">
        <sc-for list="{{tasks}}" as="k" hint-placeholder-count="3">
          <div class="q"><div><span class="{{k.cls}}">{{k.chip}}</span></div><span class="q-t">{{k.title}}</span><span class="sub">{{k.sub}}</span>
            <button class="bt bt-sm q-act" sc-camel-on-click="{{k.go}}">{{k.label}}</button></div>
        </sc-for>
        <sc-if value="{{noTask}}" hint-placeholder-val="{{ false }}"><span class="sub">対応が必要な項目はありません</span></sc-if>
      </div>''')
    swap('aria-label="通知 未読3件"')
    once('イベント受信中', '10秒ごとに更新')
    once('在庫僅少（計算値）', '在庫僅少'); once('<span class="pill-u">レーン</span>', '<span class="pill-u">台</span>')
    once('<span class="pill-lb">障害</span>', '<span class="pill-lb">通信なし</span>')
    once('<button class="bt bt-sm">CSV</button>', '<button class="bt bt-sm" sc-camel-on-click="{{csv}}">CSV</button>')
    for kind in ('b-err', 'b-pause', 'b-test', 'b-gap'):
        legend = re.search(r'<span[^>]*><span class="mc-badge ' + kind + r'"[^>]*>[^<]*</span>[^<]*</span>', t)
        if legend:
            globals()['t'] = t.replace(legend[0], '')
    inner('class="card"', '''
        <div style="display: flex; flex-direction: column; gap: 10px; min-width: 240px; padding: 22px">
          <span class="big {{sel.bigCls}}"><span class="mc-body"><span class="mc-bob"><span class="mu"><span class="mu-top"><span class="mu-scr"><span class="mu-vid"></span><span class="mu-qr"></span><span class="mu-bar"><i></i><i></i><i></i></span></span><span class="mu-led"></span></span><span class="mu-bot"><span class="mu-coin"></span><span class="mu-knob"></span><span class="mu-out"></span></span></span></span></span></span>
          <span class="disp" style="font-size: 26px">{{sel.id}}</span><span>{{sel.store}}</span>
          <div><span class="{{sel.chipCls}}">{{sel.stLabel}}</span> <span class="chip">{{sel.conn}}</span></div>
          <dl class="meta"><dt>本日売上</dt><dd>{{sel.today}}</dd><dt>最終通信</dt><dd>{{sel.last}}</dd><dt>配信中の映像</dt><dd>{{sel.sync}}</dd><dt>ボード</dt><dd>{{sel.board}}</dd><dt>モデル</dt><dd>{{sel.model}}</dd><dt>接続方法</dt><dd>{{sel.link}}</dd></dl>
        </div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 12px; min-width: 260px; padding: 22px">
          <div style="display: flex; align-items: center; gap: 8px"><span class="h3">{{sel.product}}</span><span class="chip">{{sel.price}}</span><span class="chip">在庫 {{sel.stock}}</span>
            <button class="bt bt-sm" style="margin-left: auto" sc-camel-on-click="{{close}}">閉じる</button></div>
          <div class="bar"><i style="width: {{sel.pct}}%"></i></div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap"><a class="bt bt-y bt-sm" href="/restock">在庫・補充</a><a class="bt bt-sm" href="/garage">機体の設定</a></div>
          <span class="sub">この機体群は監視のみです。遠隔の操作はできません。</span>
          <span class="h3">売上 7日間</span>
          <div class="wk"><sc-for list="{{sel.week}}" as="w" hint-placeholder-count="7"><div class="wk-col"><span class="wk-tip">{{w.tip}}</span><span class="wk-bar" style="height: {{w.pct}}%; opacity: {{w.op}}"></span></div></sc-for></div>
          <div style="display: flex; justify-content: space-between"><sc-for list="{{sel.week}}" as="w" hint-placeholder-count="7"><span class="wk-d">{{w.d}}</span></sc-for></div>
          <span class="h3">記録</span>
          <sc-for list="{{sel.events}}" as="ev" hint-placeholder-count="3"><div style="display: flex; gap: 8px"><span class="fd-t">{{ev.tm}}</span><span>{{ev.a}}<span class="sub"> {{ev.b}}</span></span></div></sc-for>
        </div>''')

def restock():
    once('本日の訪問拠点', '機体と残数', 2)
    once('訪問する拠点', '機体'); once('<span class="pill-u">拠点</span>', '<span class="pill-u">台</span>')
    once('持参する総数', '満杯までの不足'); once('<span class="pill-lb">補充を登録</span>', '<span class="pill-lb">満杯の機体</span>')
    once('レーン / {{needMachines}}台', '台 僅少'); once('{{allLanes}}レーン</span>', '{{allLanes}}台</span>')
    swap('sc-camel-on-click="{{send}}"'); swap('sc-camel-on-click="{{scan}}"'); swap('sc-camel-on-click="{{togglePause}}"')
    once('補充リストを印刷', '補充リストを印刷</button><button hidden', 1) if False else None
    swap('補充リストを印刷', '<button class="bt" sc-camel-on-click="{{print}}">補充リストを印刷</button>')
    swap('class="{{cur.saleCls}}"', '<span class="chip">{{cur.price}}</span>')
    swap('class="disp combo {{comboCls}}"')
    once('STOP {{curNo}}', '機体 {{curNo}}')
    swap('class="led {{ln.ledCls}}"')
    swap('value="{{ln.gap}}"')
    swap('レーン{{ln.no}}')
    once('前回補充から {{ln.out}}個排出', '{{ln.last}}')
    swap('value="{{cur.complete}}"')
    swap('value="{{cur.pending}}"', '''<div class="fc-form">''' + field('数えた残数（個）', 'type="number" min="0" value="{{left}}" sc-camel-on-change="{{onLeft}}"') + '''
          <button class="bt bt-y" sc-camel-on-click="{{count}}">残数を登録</button><button class="bt" sc-camel-on-click="{{next}}">次の機体へ</button></div>
          <span class="sub">残数が前回より少ない分は、現金の販売として記録します。補充したときは、先に残数を登録してから補充ボタンを押してください。</span>''')
    swap('value="{{scanning}}"'); swap('value="{{finished}}"')

def ledger():
    once('取引件数</span>', '本日の販売数</span>'); once('{{cnt}}<span class="pill-u">件</span>', '{{cnt}}<span class="pill-u">個</span>')
    once('要確認（決済○ 排出×）', '集金の差異')
    once('返金中 {{refundingCnt}} · 済 {{refundCnt}}', '{{refundCnt}}件')
    once('<button class="bt">レポート出力</button>', '<button class="bt" sc-camel-on-click="{{csv}}">レポート出力</button>')
    swap('>CSV<', '<button class="bt bt-sm" sc-camel-on-click="{{csv}}">CSV</button>')
    swap('class="clear {{clearCls}}"')
    once('テナント管理者はは', '') if False else None
    select = lambda label, value, change, items: ('<label class="fld"><span class="fld-l">%s</span><select class="inp" value="{{%s}}" sc-camel-on-change="{{%s}}"><sc-for list="{{%s}}" as="o" hint-placeholder-count="4"><option value="{{o.id}}">{{o.label}}</option></sc-for></select></label>' % (label, value, change, items))
    swap('class="gapnote"', '<div class="fc-form">' + select('機体', 'mid', 'onMid', 'mids') + field('個数', 'type="number" min="1" value="{{qty}}" sc-camel-on-change="{{onQty}}"') +
         select('決済', 'payKey', 'onPay', 'pays') + '<button class="bt bt-y bt-sm" sc-camel-on-click="{{record}}">販売を記録</button></div>')
    swap('class="{{t.payMk}}"'); swap('class="{{t.outMk}}"')
    once('{{t.payDet}}{{t.id}}', '{{t.id}}')
    swap('value="{{t.late}}"'); swap('value="{{t.waiting}}" hint-placeholder-val="{{ false }}"><span class="wait"')
    swap('value="{{t.waiting}}" hint-placeholder-val="{{ false }}">\n'); swap('value="{{t.locked}}"')
    once('決済は成立、排出は失敗。返金は{{t.where}}で行い、ここには記録だけ残します。', '返金した場合はここに記録します。')
    once('種別が分からない取引は「種別不明」のまま', '現金以外は手入力です') if '種別が分からない取引は「種別不明」のまま' in t else None
    drop_parent('value="{{pay.unN}}"') if False else None
    globals()['t'] = re.sub(r'<div[^>]*>\s*<span class="h3">(?:(?!</div>).)*?\{\{pay\.unN\}\}(?:(?!</div>).)*?</div>', '', t, flags=re.S)
    once('検索">', '検索">') if False else None
    globals()['t'], n = re.subn(r'決済端末から種別が届かなかった取引 \{\{pay\.unN\}\}[^<]*', '決済端末とはつながっていないため、現金以外の販売はこの画面で入力した分だけを数えます。', t)
    if n != 1:
        raise SystemExit('ledger: pay note')
    once('取引ID・機体IDで検索', '取引ID（S-番号）・機体IDで検索', 2)
    once('実際の返金は{{rf.where}}で行います。コンソールで行うのは記録と状態の管理です。', '実際の返金は現場や決済端末で行います。ここには記録だけ残します。')
    once('（決済○ · 排出×）', '')
    once('テナント管理者（ログイン中）', '管理者（ログイン中）')
    once('記録すると状態は「返金中」になります。実際に返金したあとで「返金完了を記録」を押すと「返金済み」に。誰が・いつ・何を記録したかは操作ログに残ります。', '記録すると「返金済み」になり、売上の合計から除きます。')
    once('返金中として記録', '返金を記録する')

def settle():
    once('未精算テナント', '未精算の機体')
    once('aria-label="テナント別の月次精算"', 'aria-label="機体別の月次精算"')
    once('金額は月間の売上合計。突合を終えたテナントから精算を確定できます。', '金額は当月の売上合計。現金の集金を登録すると突合できます。')
    swap('sc-camel-on-click="{{startMatch}}"')
    once('取引件数（決済ログ）', '販売数'); once('突合済み（排出ログと一致）', '集金・入力で確認済み'); once('データなし（機体×日）', '販売記録なし（機体×日）')
    once('不一致（そのまま記録）', '集金額に差異'); once('データなし・欠落区間（数えない）', '販売記録なし'); once('未照合', '未集金')
    swap('value="{{isIdle}}"', '<div class="fc-form">' + field('回収した現金（円）　計算上は {{expected}}', 'type="number" min="0" value="{{amount}}" sc-camel-on-change="{{onAmount}}"') +
         '<button class="bt bt-y" sc-camel-on-click="{{collect}}">集金を登録して突合</button></div>')
    swap('value="{{doneClean}}"'); swap('value="{{doneDiff}}"')
    once('手数料<span class="sub"> {{t.rate}}%（プラン設定値）</span></span><b>− {{t.fee}}</b>', 'うち現金</span><b>{{t.cash}}</b>') if False else None
    a = t.index('手数料<span'); s0 = t.rfind('<div class="srow"', 0, a); s1 = t.index('</div>', a) + 6
    globals()['t'] = t[:s0] + '<div class="srow"><span>うち現金</span><b>{{t.cash}}</b></div><div class="srow"><span>うち現金以外</span><b>{{t.other}}</b></div>' + t[s1:]
    once('{{t.net}}', '{{t.sales}}')
    swap('value="{{t.busy}}" hint-placeholder-val="{{ false }}"><span class="wait"')
    swap('href="Ledger.dc.html">詳細を見る', '<a class="bt bt-sm" href="/ledger">詳細を見る</a>')
    swap('value="{{needMatch}}"'); swap('value="{{t.busy}}"'); swap('value="{{showNext}}"'); swap('value="{{allSettled}}"')
    once('{{confirmLabel}}', '精算を確定する')
    once('{{h.month}}分', '{{h.month}}分')

def garage():
    once('<span class="pill-lb">未割当</span>', '<span class="pill-lb">商品未設定</span>')
    once('<span class="pill-lb">保管中</span>', '<span class="pill-lb">通信なし</span>')
    once('aria-label="テナント"', 'aria-label="拠点"'); once('>テナント</span>', '>拠点</span>'); once('{{tenantCount}}社', '{{tenantCount}}か所')
    swap('class="ph"')
    drop_parent('sc-camel-on-click="{{addTenant}}"')
    once('色＝テナント', '色＝機体')
    a = t.index('<sc-for list="{{tenants}}" as="tn" hint-placeholder-count="4"><span'); e = t.index('</sc-for>', a) + 9
    globals()['t'] = t[:a] + t[e:]
    swap('未割当</span>\n') if False else None
    globals()['t'] = re.sub(r'<span[^>]*><span class="sw"[^>]*></span>未割当</span>', '', t)
    once('<dt>製造日</dt>', '<dt>シリアル番号</dt>'); once('<dt>テナント</dt>', '<dt>設置位置</dt>')
    swap('value="{{pick.canResume}}"')
    once('aria-label="プロビジョニング"', 'aria-label="機体の設定"'); once('>プロビジョニング</span>', '>機体の設定</span>')
    swap('value="{{wz.hasCrate}}"')
    once('ESP32 ＋ Android 対応付け済み', 'Android 端末 登録済み')
    for key in ('wz.s1', 'wz.s2', 'wz.parked', 'wz.s3', 'wz.s4'):
        swap('value="{{%s}}"' % key)
    swap('value="{{wz.isDone}}" hint-placeholder-val="{{ false }}">\n', '''<span class="sub">{{seenText}}</span>
      <div class="fc-form"><sc-for list="{{fields}}" as="f" hint-placeholder-count="8"><label class="fld"><span class="fld-l">{{f.label}}</span><input class="inp" type="{{f.type}}" value="{{f.val}}" sc-camel-on-change="{{f.on}}"></label></sc-for></div>
      <button class="bt bt-y" sc-camel-on-click="{{save}}">保存する</button>
      <div class="fc-wall-group" aria-label="待機映像グループ">
        <h3>待機映像グループ <span class="chip">{{groupCabinet}}</span></h3>
        <p>保存済み：{{groupCurrent}}。所属の保存だけでは映像は切り替わりません。</p>
        <sc-if value="{{groupReady}}" hint-placeholder-val="{{ false }}">
          <div class="fc-wall-options"><sc-for list="{{groupChoices}}" as="g" hint-placeholder-count="0">
            <button type="button" class="{{g.cls}}" aria-pressed="{{g.pressed}}" sc-camel-on-click="{{g.choose}}">{{g.label}}</button>
          </sc-for></div>
        </sc-if>
        <div class="fc-wall-options">
          <sc-if value="{{groupDirty}}" hint-placeholder-val="{{ false }}"><button type="button" class="bt bt-y bt-sm" sc-camel-on-click="{{saveGroupChoice}}">所属を保存</button></sc-if>
          <button type="button" class="bt bt-sm" sc-camel-on-click="{{reloadGroups}}">割り当てを再読み込み</button>
          <a href="/groups" class="bt bt-sm">グループ設定・映像配信</a>
        </div>
        <p role="status">{{groupNote}}</p>
      </div>''')

def upload():
    pass

for name, guid in zip(NAMES, ORDER):
    pass
upload_guid = '98f01c24-c776-4b16-93e1-e11234a46657'
for current, guid in [('home', ORDER[0]), ('restock', ORDER[1]), ('ledger', ORDER[2]), ('settle', ORDER[3]), ('garage', ORDER[4]), ('upload', upload_guid)]:
    page = unpack(MAN[guid]).decode('utf-8')
    man, t = block(page, 'manifest'), block(page, 'template')
    externals = block(page, 'ext_resources') or []
    ids = {}
    for uuid, meta in man.items():
        data = unpack(meta)
        ids[uuid] = hashlib.sha256(data).hexdigest()[:36]
        ASSETS[ids[uuid]] = {'mime': meta['mime'], 'data': base64.b64encode(data).decode()}
        t = t.replace(uuid, '/assets/' + ids[uuid])
    resources = {x['id']: '/assets/' + ids[x['uuid']] for x in externals if x['uuid'] in ids}
    t = re.sub(r'\s(?:integrity|crossorigin)="[^"]*"', '', t)
    logic = re.search(r'(<script type="text/x-dc"[^>]*>)([\s\S]*?)(</script>)', t)
    if current == 'upload':
        import importlib.util
        spec = importlib.util.spec_from_file_location('up', HERE / 'wall4_upload_patch.py')
        up = importlib.util.module_from_spec(spec); spec.loader.exec_module(up)
        t = up.patch(t)
        kit = (HERE / 'wall4-convert.js').read_text(encoding='utf-8')
    else:
        code = (HERE / 'pages' / (current + '.js')).read_text(encoding='utf-8')
        t = t[:logic.start(2)] + '\n' + code + t[logic.end(2):]
        globals()[current]()
        kit = (HERE / 'pages' / 'common.js').read_text(encoding='utf-8')
    for source, target in LINKS.items():
        t = t.replace('href="%s.dc.html"' % source, 'href="%s"' % target)
    if re.search(r'href="\w+\.dc\.html"', t):
        raise SystemExit(current + ': unmapped link')
    t = t.replace('みなとカプセル商会', '4面ウォール').replace('プラットフォーム管理者 · 全テナント', '4面ウォール')
    t = t.replace('テナント管理者', '管理者').replace('プラットフォーム管理者', '管理者')
    t = t.replace('<span>,</span>', '<sc-if value="{{odoComma}}" hint-placeholder-val="{{ true }}"><span>,</span></sc-if>')
    t = t.replace('同じ機体の他レーン', '残あり')
    t = t.replace('<div class="root {{fx}}"', NOTE + '<div class="root {{fx}}"', 1) if current != 'upload' else t
    head = '<script>window.__resources=%s</script><script>%s</script>' % (json.dumps(resources), kit)
    t, n = re.subn(r'(<head[^>]*>)', lambda m: m[1] + head, t, count=1)
    if n != 1:
        raise SystemExit(current + ': no head')
    garage_style = '<style>.fc-wall-group{margin-top:14px;padding:12px;border:2px solid #1e1b3a;border-radius:14px;background:#fff;color:#1e1b3a;min-width:0}.fc-wall-group h3,.fc-wall-group p{margin:0 0 8px;overflow-wrap:anywhere}.fc-wall-group p:empty{display:none}.fc-wall-options{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px}.fc-wall-options .bt{white-space:normal;text-align:left;max-width:100%}</style>' if current == 'garage' else ''
    PAGES[current] = t.replace('</head>', EXTRA + garage_style + '</head>', 1)
    print(current, len(PAGES[current]))

(HERE / 'wall4-pages.js').write_text('export default ' + json.dumps(PAGES, ensure_ascii=False) + ';\n', encoding='utf-8', newline='\n')
(HERE / 'wall4-assets.json').write_text(json.dumps(ASSETS), encoding='utf-8')
print('assets', len(ASSETS), sum(len(a['data']) for a in ASSETS.values()))
