"""Screen 07 patches, applied by build_wall4_pages.py."""
import re
from wall4_stills_patch import patch_stills

def patch(source):
    t = source
    def once(old, new, count=1):
        nonlocal t
        if t.count(old) != count:
            raise SystemExit('expected %d of %r, found %d' % (count, old[:60], t.count(old)))
        t = t.replace(old, new)

    def span(start, end, new):
        """Replace from `start` up to (not including) `end`."""
        nonlocal t
        if t.count(start) != 1:
            raise SystemExit('missing start ' + start)
        a = t.index(start)
        t = t[:a] + new + t[t.index(end, a):]

    # ---------- logic ----------
    span('  samples() {', '  store() {', r'''  samples() {
        return [this.state.media || { file: '未選択', w: 960, h: 1200, sec: 1, mb: 0 }];
      }

      seed() {
        return {
          stores: [{ id: 'w', name: '4面ウォール', rows: 2, cols: 2, ids: ['M-33', 'M-34', 'M-32', 'M-31'], route: 'Cloudflare' }],
          storeId: 'w', sel: { w: [0, 1, 2, 3] },
          kind: 'wall', clips: {}, mode: 'join', src: 0, media: null, upPh: 'none',
          fit: 'fill', posX: 50, posY: 50, zoom: 100,
          exPh: 'idle', exPct: 0, msg: '', clock: this.hm(), playing: false, t: 0, real: false,
        };
      }

      componentDidMount() {
        const v = this.video = document.createElement('video');
        v.muted = true; v.loop = true; v.playsInline = true;
        this.loadClips();
        const paint = () => {
          if (v.videoWidth && v.readyState >= 2) {
            document.querySelectorAll('canvas.fv').forEach((c) => {
              const w = Math.min(640, v.videoWidth);
              const h = Math.round(w * v.videoHeight / v.videoWidth);
              if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
              c.getContext('2d').drawImage(v, 0, 0, w, h);
            });
          }
          this._raf = requestAnimationFrame(paint);
        };
        paint();
        this._iv = setInterval(() => this.setState({ clock: this.hm() }), 20000);
        this._pl = setInterval(() => {
          if (!v.paused && this.state.exPh !== 'run') this.setState({ t: v.currentTime, playing: true });
        }, 100);
      }

      async loadClips() {
        try {
          const r = await fetch('/api/v2/signage', { headers: { Accept: 'application/json' } });
          if (r.ok) this.setState({ clips: (await r.json()).effects || {} });
        } catch (e) { /* the status line stays blank */ }
      }

      setKind(kind) {
        if (this.state.exPh === 'run') return;
        this.edit({ kind: kind, mode: kind === 'wall' ? 'join' : 'each', exPh: 'idle', msg: '', posX: 50, posY: 50, zoom: 100 });
      }

      componentWillUnmount() {
        clearInterval(this._iv);
        clearInterval(this._pl);
        cancelAnimationFrame(this._raf);
      }

    ''')

    span('  /* 再生：全台が', '  toggleCell(k) {', r'''  togglePlay() {
        const v = this.video;
        if (!this.state.media || this.state.exPh === 'run') return;
        if (v.paused) { v.play(); this.setState({ playing: true }); }
        else { v.pause(); this.setState({ playing: false }); }
      }

      seek(x) {
        if (!this.state.media || this.state.exPh === 'run') return;
        this.video.currentTime = x;
        this.setState({ t: x });
      }

      pickFile(e) {
        const f = e.target.files[0];
        if (!f || this.state.exPh === 'run') return;
        const v = this.video;
        this.edit({ media: null, upPh: 'none', playing: false, t: 0, msg: '読み込み中…' });
        v.onloadedmetadata = () => {
          const media = { file: f.name, w: v.videoWidth, h: v.videoHeight, sec: v.duration, mb: f.size / 1048576 };
          if (!(media.sec >= 1 && media.sec <= 120) || !media.w) { this.setState({ msg: '長さは1〜120秒の動画にしてください' }); return; }
          this.edit({ media: media, upPh: 'ready', posX: 50, posY: 50, zoom: 100, msg: '' });
          v.play().then(() => this.setState({ playing: true }), () => {});
        };
        v.onerror = () => this.setState({ msg: 'この動画はブラウザーで開けません' });
        URL.revokeObjectURL(v.src);
        v.src = URL.createObjectURL(f);
      }

    ''')

    span('  doExport(n) {', '  /* 切り抜きの計算', r'''  async doExport(n) {
        const S = this.state;
        if (S.upPh !== 'ready' || S.exPh === 'run' || n < 1) return;
        const v = this.video;
        const G = this.geo();
        const kind = S.kind;
        /* 画面のプレビューと同じ計算で、4台分を1枚(960×1200)に並べる */
        const parts = G.pos.map((p) => ({ x: (p.k % 2) * 480, y: Math.floor(p.k / 2) * 600, a: G.join ? G.at(p.r - G.r0, p.c - G.c0) : G.at(0, 0) }));
        const draw = (g) => {
          g.fillStyle = '#000';
          g.fillRect(0, 0, 960, 1200);
          if (kind !== 'wall') {
            /* 決済完了と排出は1台分の映像。画面いっぱいに描く */
            const a = G.at(0, 0);
            g.drawImage(v, a.vl * 9.6, a.vt * 12, a.vw * 9.6, a.vh * 12);
            return;
          }
          parts.forEach((p) => {
            g.save();
            g.beginPath();
            g.rect(p.x, p.y, 480, 600);
            g.clip();
            g.drawImage(v, p.x + p.a.vl * 4.8, p.y + p.a.vt * 6, p.a.vw * 4.8, p.a.vh * 6);
            g.restore();
          });
        };
        this.setState({ exPh: 'run', exPct: 0, msg: '変換の準備中…', playing: false });
        try {
          const out = await window.wallKit.convert(v, draw, (i, total) => this.setState({ exPct: Math.round(100 * i / total), t: v.currentTime, msg: '変換中… ' + i + ' / ' + total + 'コマ' }));
          this.setState({ exPct: 100, msg: '送信中… ' + (out.blob.size / 1048576).toFixed(1) + 'MB' });
          if (kind !== 'wall' && out.ms > 30000) throw new Error('決済完了と排出の映像は30秒までです');
          await window.wallKit.post(kind === 'wall' ? '/api/media' : '/api/effect/' + kind, out.blob, { 'Content-Type': 'video/mp4', 'X-Duration-Ms': String(out.ms), 'X-Video-Name': encodeURIComponent(S.media.file.slice(0, 180).toWellFormed()) });
          this.setState({ exPh: 'done', msg: kind === 'wall' ? '配信しました。30秒ほどで4台に反映されます' : '登録しました。30秒ほどで4台に届き、各台が自分の' + (kind === 'payment' ? '決済完了' : '排出') + 'の時だけ流します' });
          this.loadClips();
          window.dispatchEvent(new Event('wall4-media-changed'));
        } catch (e) {
          this.setState({ exPh: 'idle', msg: '失敗: ' + e.message });
        }
        v.play().then(() => this.setState({ playing: true }), () => {});
      }

      async resetWall() {
        if (this.state.exPh === 'run') return;
        this.setState({ msg: '切り替え中…' });
        try {
          const kind = this.state.kind;
          await window.wallKit.post(kind === 'wall' ? '/api/media/reset' : '/api/effect/' + kind + '/reset', '{}', { 'Content-Type': 'application/json' });
          this.setState({ exPh: 'idle', msg: kind === 'wall' ? '内蔵の映像に戻しました' : '登録を外しました' });
          this.loadClips();
          window.dispatchEvent(new Event('wall4-media-changed'));
        } catch (e) {
          this.setState({ msg: '失敗: ' + e.message });
        }
      }

    ''')

    once("const join = S.mode === 'join';", "const join = S.mode === 'join' && S.kind === 'wall';")
    once('return { sw: 121, sh: 215, px: 1080, py: 1920, gx: 70, gy: 140 };', 'return { sw: 480, sh: 600, px: 480, py: 600, gx: 216, gy: 528 };')
    span('    const ob = this.obs(sm.art', '    const tiles = [];', '''    const withOb = (o) => {
          o.ar = D.sw + ' / ' + D.sh;
          return o;
        };
    ''')
    span('      title: S.title,', '      geo: {\n        label: label', '''      msg: S.msg, hasMsg: !!S.msg,
          onPick: (e) => this.pickFile(e),
          kinds: [['wall', '待機映像', '4面で1本'], ['payment', '決済完了', '決済した台だけ'], ['dispense', '排出', '排出した台だけ']].map((k) => ({
            label: k[1], sub: k[2], on: S.kind === k[0], cls: 'sg' + (S.kind === k[0] ? ' sg-on' : ''), pick: () => this.setKind(k[0]),
          })),
          clipNote: ['決済完了 ' + (S.clips.paymentApproved && S.clips.paymentApproved.sha256 ? (S.clips.paymentApproved.durationMs / 1000).toFixed(1) + '秒' : '未登録'), '排出 ' + (S.clips.dispensing && S.clips.dispensing.sha256 ? (S.clips.dispensing.durationMs / 1000).toFixed(1) + '秒' : '未登録')].join(' · '),
          resetLabel: S.kind === 'wall' ? '内蔵の映像に戻す' : S.kind === 'payment' ? '決済完了の映像を外す' : '排出の映像を外す',
          resetWall: () => this.resetWall(),
          src: {
            ar: sm.w + ' / ' + sm.h, file: sm.file,
            res: S.media ? sm.w + ' × ' + sm.h : '—',
            len: S.media ? sm.sec.toFixed(1) + '秒' : '—',
            fmt: S.media ? sm.mb.toFixed(1) + 'MB' : '—',
            st: ready ? '読み込み済み' : '未選択',
            stCls: 'chip ' + (ready ? 'c-ok' : 'c-low'),
          },

    ''')
    once("durMax: sm.sec, tNow: Number(S.t.toFixed(1)),", "durMax: sm.sec.toFixed(1), tNow: Number(S.t.toFixed(1)),")
    once("tLabel: '0:' + ('0' + Math.floor(S.t)).slice(-2) + ' / ' + sm.dur,", "tLabel: S.t.toFixed(1) + ' / ' + (S.media ? sm.sec.toFixed(1) : '0.0') + '秒',")
    once("scr: D.sw + ' × ' + D.sh + ' mm',", "scr: '未実測',")
    once("px: D.px + ' × ' + D.py + '（縦長）',", "px: '1024 × 1280',")
    once("gap: '横 ' + D.gx + ' mm · 縦 ' + D.gy + ' mm',", "gap: '横45% · 縦88%',")
    span('      ex: {\n', '      doExport: () => this.doExport(n),', '''      ex: {
            run: run, done: done,
            pct: S.exPct,
            btLabel: run ? '作成中…' : done ? 'もう一度作成' : S.kind === 'wall' ? n + '台分の動画を作成' : (S.kind === 'payment' ? '決済完了' : '排出') + 'の動画を登録',
            btCls: !ready || run ? 'bt-off' : done ? '' : 'bt-y',
          },
    ''')

    # ---------- markup ----------
    once('みなとカプセル商会', '4面ウォール')
    once('<span>テナント管理者</span>', '<span>管理者</span>')
    span('      <div class="drop">', '      <dl class="meta">', '''      <div class="drop">
            <span class="srcthumb" style="aspect-ratio: {{src.ar}}"><canvas class="fv"></canvas></span>
            <input id="pick" type="file" accept="video/mp4,video/*" sc-camel-on-change="{{onPick}}" aria-label="動画を選ぶ" style="max-width: 100%">
          </div>
    ''')
    once('<dt>解像度</dt><dd>{{src.res}}</dd>', '<dt>解像度</dt><dd id="res">{{src.res}}</dd>')
    once('<dt>長さ / フレーム</dt><dd>{{src.len}}</dd>', '<dt>長さ</dt><dd id="len">{{src.len}}</dd>')
    once('<dt>形式 / サイズ</dt><dd>{{src.fmt}}</dd>', '<dt>サイズ</dt><dd>{{src.fmt}}</dd>')
    span('      <div style="display: flex; flex-direction: column; gap: 6px">\n        <span class="fld-l">別の動画を選ぶ', '      <div style="margin-top: auto;', '''      <div class="notes">
            <span>1〜120秒の動画。音声は使いません</span>
            <span>このブラウザー（Chrome / Edge）で4台の画面に合わせて変換</span>
            <span>変換後25MBまで</span>
          </div>

    ''')
    span('        <span class="sub">クラウドで台ごとの動画に', '      </div>\n    </section>\n\n    <section class="pn" aria-label="切り抜き"', '''        <span class="sub">4台分をまとめて作成し、そのまま配信します。</span>
            <sc-if value="{{ex.run}}" hint-placeholder-val="{{ false }}">
              <div class="bar" role="progressbar" aria-label="作成の進み具合"><i style="width: {{ex.pct}}%"></i></div>
            </sc-if>
            <sc-if value="{{hasMsg}}" hint-placeholder-val="{{ false }}">
              <span id="msg" class="sub" role="status" style="color: #1E1B3A">{{msg}}</span>
            </sc-if>
            <button id="go" class="bt {{ex.btCls}}" sc-camel-on-click="{{doExport}}">{{ex.btLabel}}</button>
            <button id="reset" class="bt bt-sm" sc-camel-on-click="{{resetWall}}">{{resetLabel}}</button>
    ''')
    t, n = re.subn(r'(<section class="pn" aria-label="動画"[^>]*>)', r'''\1
            <div style="display: flex; flex-direction: column; gap: 6px">
              <span class="fld-l">配信先</span>
              <sc-for list="{{kinds}}" as="k" hint-placeholder-count="3">
                <button class="{{k.cls}}" sc-camel-on-click="{{k.pick}}" aria-pressed="{{k.on}}"><span>{{k.label}}</span><em>{{k.sub}}</em></button>
              </sc-for>
              <span id="clips" class="sub">{{clipNote}}</span>
            </div>''', t)
    if n != 1:
        raise SystemExit('expected the video panel')
    once('.tile-x .vw{display:none}', '.tile-x .vw{display:none}\ncanvas.fv{position:absolute;left:0;top:0;width:100%;height:100%}')
    # video frames replace the drawn sample art
    t, n = re.subn(r'<b class="\{\{[vt]\.bgc\}\}"[^>]*></b>(?:<i [^>]*></i>){8}', '<canvas class="fv"></canvas>', t)
    if n != 3:
        raise SystemExit('expected 3 art layers, found %d' % n)
    once('<span class="vw {{v.art}}"', '<span class="vw"')
    once('<span class="vw {{t.art}}"', '<span class="vw"', 2)
    once('仮の値（実測値に差し替え）', '仮の値（カメラ画像から目測）')
    return patch_stills(t)
