"""Add still image input to the Wall4 upload UI without changing the device contract."""
def patch_stills(t):
    def once(a,b,n=1):
        nonlocal t
        if t.count(a)!=n: raise ValueError((a[:96],t.count(a),n))
        t=t.replace(a,b)

    once("kind: 'wall', clips: {}, mode:", "kind: 'wall', clips: {}, stillLength: { wall: '20', payment: '6', dispense: '8' }, mode:")
    once("""        const paint = () => {
          if (v.videoWidth && v.readyState >= 2) {
            document.querySelectorAll('canvas.fv').forEach((c) => {
              const w = Math.min(640, v.videoWidth);
              const h = Math.round(w * v.videoHeight / v.videoWidth);
              if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
              c.getContext('2d').drawImage(v, 0, 0, w, h);
            });
          }""", """        const painted = new WeakMap();
        const paint = () => {
          const still = this.stillBitmap;
          const source = still || (v.videoWidth && v.readyState >= 2 ? v : null);
          if (source) {
            const sw = still ? still.width : v.videoWidth, sh = still ? still.height : v.videoHeight;
            const w = Math.min(640, sw), h = Math.max(1, Math.round(w * sh / sw));
            document.querySelectorAll('canvas.fv').forEach((c) => {
              if (still && painted.get(c) === still) return;
              if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
              const g = c.getContext('2d');
              g.clearRect(0, 0, w, h);
              g.drawImage(source, 0, 0, w, h);
              if (still) painted.set(c, still); else painted.delete(c);
            });
          }""")
    once("        cancelAnimationFrame(this._raf);", """        cancelAnimationFrame(this._raf);
        this.fileSelection = null;
        this.releaseSource();""")
    once("if (!this.state.media || this.state.exPh === 'run') return;", "if (!this.state.media || this.state.media.still || this.state.exPh === 'run') return;",2)
    once("      pickFile(e) {\n", """      releaseSource() {
        const v = this.video;
        if (!v) return;
        v.pause(); v.onloadedmetadata = null; v.onerror = null;
        if (v.hasAttribute('src')) { URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }
        if (this.stillBitmap) { this.stillBitmap.close(); this.stillBitmap = null; }
        document.querySelectorAll('canvas.fv').forEach(c => c.getContext('2d').clearRect(0, 0, c.width, c.height));
      }

      async pickFile(e) {
""")
    once("""        const v = this.video;
        this.edit({ media: null, upPh: 'none', playing: false, t: 0, msg: '読み込み中…' });
        v.onloadedmetadata""",r"""        const v = this.video;
        const selection = this.fileSelection = Symbol();
        this.releaseSource();
        this.edit({ media: null, upPh: 'none', exPh: 'idle', playing: false, t: 0, msg: '読み込み中…' });
        if (/^image\/(?:png|jpeg|webp)$/i.test(f.type) || /\.(?:png|jpe?g|webp)$/i.test(f.name)) {
          try {
            if (f.size > 20 * 1024 * 1024) throw Error('静止画は20MBまでです');
            const bmp = await createImageBitmap(f);
            if (selection !== this.fileSelection) { bmp.close(); return; }
            if (!bmp.width || !bmp.height || bmp.width * bmp.height > 36000000 || Math.max(bmp.width, bmp.height) > 8192) {
              bmp.close(); throw Error('静止画は長辺8192px、3600万画素までです');
            }
            this.stillBitmap = bmp;
            this.edit({ media: { file: f.name, w: bmp.width, h: bmp.height, sec: 1, mb: f.size / 1048576, still: true },
              upPh: 'ready', posX: 50, posY: 50, zoom: 100, msg: '' });
          } catch (err) {
            if (selection === this.fileSelection) this.setState({ msg: err instanceof DOMException ? 'この画像は開けません。JPEG・PNG・WebPを選んでください' : (err.message || '画像を読み込めません') });
          }
          return;
        }
        if (/^image\//i.test(f.type) || /\.(?:gif|svg|avif|heic|heif|bmp|tiff?)$/i.test(f.name)) {
          this.setState({ msg: '静止画はJPEG・PNG・WebPを選んでください' }); return;
        }
        v.onloadedmetadata""")
    once("""        v.onloadedmetadata = () => {
          const media =""","""        v.onloadedmetadata = () => {
          if (selection !== this.fileSelection) return;
          const media =""")
    once("""          v.play().then(() => this.setState({ playing: true }), () => {});""", """          v.play().then(() => { if (selection === this.fileSelection) this.setState({ playing: true }); }, () => {});""")
    once("        URL.revokeObjectURL(v.src);\n        v.src = URL.createObjectURL(f);","        v.src = URL.createObjectURL(f);")
    once("        const kind = S.kind;\n        /* 画面", """        const kind = S.kind;
        const still = S.media.still === true;
        const maxSec = kind === 'wall' ? 120 : 30;
        const stillSec = Number(S.stillLength[kind]);
        if (still && (!Number.isInteger(stillSec) || stillSec < 1 || stillSec > maxSec)) {
          this.setState({ msg: '表示秒数は1〜' + maxSec + 'の整数で入力してください' });
          return;
        }
        const source = still ? this.stillBitmap : v;
        if (!source) return;
        /* 画面""")
    once("g.drawImage(v, a.vl", "g.drawImage(source, a.vl")
    once("g.drawImage(v, p.x", "g.drawImage(source, p.x")
    once("""t: v.currentTime, msg: '変換中… ' + i + ' / ' + total + 'コマ' }));""","""t: still ? 0 : v.currentTime, msg: '変換中… ' + i + ' / ' + total + 'コマ' }), still ? stillSec : null);""")
    once("""        v.play().then(() => this.setState({ playing: true }), () => {});
      }

      async resetWall""","""        if (!still) v.play().then(() => this.setState({ playing: true }), () => {});
      }

      async resetWall""")
    once("          onPick: (e) => this.pickFile(e),", """          onPick: (e) => this.pickFile(e),
          isStill: S.media?.still === true,
          stillSec: S.stillLength[S.kind],
          maxStillSec: S.kind === 'wall' ? 120 : 30,
          onStillSec: (e) => { if (this.state.exPh !== 'run') this.setState({ stillLength: { ...this.state.stillLength, [S.kind]: e.target.value }, exPh: 'idle' }); },""")
    once("len: S.media ? sm.sec.toFixed(1) + '秒' : '—',","len: S.media ? (S.media.still ? '静止画' : sm.sec.toFixed(1) + '秒') : '—',")
    once("['動画のアップロード', '表示する台', '切り抜き', '台ごとの動画を作成']","['素材を選ぶ', '表示する台', '切り抜き', '配信素材を作成']")
    once("done ? 'もう一度作成' : S.kind === 'wall' ?", "done ? 'もう一度作成' : S.media?.still ? (S.kind === 'wall' ? '待機用の静止画を登録' : S.kind === 'payment' ? '決済完了の静止画を登録' : '排出の静止画を登録') : S.kind === 'wall' ?")
    once('accept="video/mp4,video/*"', 'accept="video/mp4,video/*,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"')
    once('aria-label="動画を選ぶ"', 'aria-label="動画または静止画を選ぶ"')
    once('class="pn" aria-label="動画"', 'class="pn" aria-label="動画・静止画"')
    once('<span>1〜120秒の動画。音声は使いません</span>', """<span>静止画はJPEG・PNG・WebP（20MBまで）</span>
            <span>動画は待機1〜120秒、決済完了・排出1〜30秒。音声は使いません</span>
            <sc-if value="{{isStill}}" hint-placeholder-val="{{ false }}">
              <label for="still-seconds" style="display:flex;align-items:center;gap:8px;margin-top:8px">表示秒数
                <input id="still-seconds" type="number" min="1" max="{{maxStillSec}}" step="1" value="{{stillSec}}" sc-camel-on-change="{{onStillSec}}" style="width:6em"> 秒
              </label>
              <span class="sub">待機枠は同じ画像を表示し続けます。決済完了・排出は指定秒数で待機表示に戻ります。</span>
            </sc-if>""")
    once('<button class="bt bt-sm {{playCls}}" sc-camel-on-click="{{togglePlay}}"','<button class="bt bt-sm {{playCls}}" disabled="{{isStill}}" sc-camel-on-click="{{togglePlay}}"')
    once('<input class="seek" type="range"', '<input class="seek" type="range" disabled="{{isStill}}"')
    once("<span class=\"tm\">{{tLabel}}</span>", "<span class=\"tm\">{{tLabel}}</span>")
    once("tLabel: S.t.toFixed(1) +", "tLabel: S.media?.still ? '静止画' : S.t.toFixed(1) +")
    return t
