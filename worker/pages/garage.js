class Component extends DCLogic {
  constructor(...a) { super(...a); this.state = {d: null, pick: 'M-33', filter: 'all', form: null, clock: '', note: '', groupDb:null, groupDraft:null, groupBusy:false, groupNote:''}; }
  componentDidMount() { fc.attach(this); this.loadGroups(); }
  componentWillUnmount() { fc.detach(this); }
  async loadGroups() {
    this.setState({groupBusy: true, groupDraft: null, groupNote: '読み込み中…'});
    try {
      const r = await fetch('/api/groups', {credentials: 'same-origin', cache: 'no-store'});
      if (r.status === 401) { location.href = '/login'; return; }
      if (!r.ok) throw Error('read');
      this.setState({groupDb: await r.json(), groupNote: ''});
    } catch {
      this.setState({groupDb: null, groupNote: 'グループ設定を読み込めません。再読み込みしてください。'});
    } finally { this.setState({groupBusy: false}); }
  }
  async saveGroup(id, target, db) {
    if (this.state.groupBusy || !id || target === null || this.state.groupDb !== db) return;
    const before = db.layout.groups.find(g => g.members.includes(id));
    if ((before?.id || '') === target) return;
    const affected = [before?.id, target].filter(Boolean);
    if (db.active.some(g => affected.includes(g.id))) {
      this.setState({groupNote: '配信中のグループは変更できません。「グループ設定・映像配信」で対象の配信を解除してから変更してください。'});
      return;
    }
    const groups = db.layout.groups.map(g => ({...g, members: g.members.filter(mid => mid !== id)}));
    if (target) {
      let g = groups.find(x => x.id === target);
      if (!g) { g = {id: target, name: 'グループ ' + target.slice(1), members: []}; groups.push(g); }
      g.members.push(id);
    }
    const next = groups.filter(g => g.members.length);
    const tiles = new Map(db.cabinets.map(c => [c.id,c]));
    const isRectangle = g => {
      const pos = g.members.map(mid => tiles.get(mid));
      if (pos.some(p => !p)) return false;
      const x = pos.map(p => p.col), y = pos.map(p => p.row);
      return (Math.max(...x)-Math.min(...x)+1)*(Math.max(...y)-Math.min(...y)+1) === pos.length;
    };
    if (next.some(g => !isRectangle(g))) {
      this.setState({groupNote: 'グループは隣り合う2台、4台、または1台です。まとめて組み替える場合は「グループ設定・映像配信」を使ってください。'});
      return;
    }
    this.setState({groupBusy: true, groupNote: '保存中…'});
    try {
      const r = await fetch('/api/groups', {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({expectedRevision:db.layout.revision, groups:next})});
      if (r.status === 401) { location.href = '/login'; return; }
      const result = await r.json();
      if (r.status === 409) {
        await this.loadGroups();
        this.setState({groupNote:'設定または配信状態が変わりました。現在の割り当てを確認し直してください。'});
        return;
      }
      if (!r.ok) throw Error('write');
      this.setState({groupDb:result, groupDraft:null, groupNote:id + ' の所属を保存しました。表示中の映像は変わりません。'});
    } catch {
      this.setState({groupNote:'結果を確認できませんでした。再読み込みして現在の割り当てを確認してください。'});
    } finally { this.setState({groupBusy:false}); }
  }
  renderVals() {
    const S = this.state, d = S.d || {machines: {}, units: {}, log: [], seen: {}, now: Date.now()};
    const ids = Object.keys(d.units), COLOR = fc.COLOR;
    const live = (i) => fc.online(d, i), nLive = ids.filter(live).length;
    const configured = (i) => d.machines[i].product !== '未設定の商品';
    const nUn = ids.filter((i) => !configured(i)).length;
    const filters = [['all', 'すべて', ids.length], ['live', '稼働中', nLive], ['off', '通信なし', ids.length - nLive]].map((f) => ({
      label: f[1], n: f[2], on: S.filter === f[0], cls: 'fchip' + (S.filter === f[0] ? ' fchip-on' : ''), pick: () => this.setState({filter: f[0]})}));
    const fleet = ids.map((i, k) => {
      const hit = S.filter === 'all' || (S.filter === 'live') === live(i), tip = i + ' · ' + d.units[i].pos + ' · ' + (live(i) ? '稼働中' : '通信なし');
      return {short: i, color: COLOR[i], dot: live(i) ? '#FFCE3A' : 'transparent', isBox: false, isMc: true, badge: live(i) ? '' : '?', badgeCls: live(i) ? 'b-none' : 'b-st',
        cls: 'tk' + (live(i) ? ' tk-live' : '') + (hit ? '' : ' tk-dim') + (S.pick === i ? ' tk-on' : ''), tip, delay: (-(k * .31)).toFixed(2) + 's',
        pick: () => this.setState({pick: i, form: null, note: '', groupDraft:null, groupNote:''})};
    });
    const id = d.machines[S.pick] ? S.pick : ids[0];
    const m = d.machines[id] || {product: '', price: 0, cap: 1, th: 0, stock: null, maker: '', model: '', sn: '', note: ''};
    const u = d.units[id] || {pos: '', ip: ''}, seen = d.seen[id];
    const form = S.form || m;
    const db = S.groupDb, group = db?.layout.groups.find(g => g.members.includes(id));
    const current = group?.id || '', selected = S.groupDraft ?? current;
    const field = (key, label, type) => ({label, type: type || 'text', val: form[key],
      on: (e) => this.setState({form: Object.assign({}, this.state.form || m, {[key]: e.target.value})})});
    const steps = [['機体登録', !!seen], ['映像の割当', !!(seen && seen.sha256)], ['商品設定', !!d.machines[id] && configured(id)], ['在庫登録', m.stock !== null]];
    const first = steps.findIndex((s) => !s[1]);
    return Object.assign(fc.header(this), {
      nAll: ids.length, nLive, nUn, nStored: ids.length - nLive, fleetBump: '', liveBump: '',
      tenants: [{name: '4面ウォール', plan: '2行×2列', c: '#FF6257', n: ids.length, st: '稼働中 ' + nLive, stCls: 'chip ' + (nLive ? 'c-ok' : 'c-off'), cls: 'tn'}], tenantCount: 1,
      filters, fleet,
      pick: {id: id || '', maker: m.maker || '未登録', model: m.model || '未登録', made: m.sn || '未登録', st: live(id) ? '稼働中' : '通信なし', tenant: u.pos + ' · IP末尾 ' + u.ip},
      wz: {mid: id || '', asCls: 'as-' + (first < 0 ? 4 : first), color: COLOR[id], dot0: '#FF6257', dot1: '#FFCE3A', dot2: '#5C9DFF', store: u.pos,
        pairCls: seen ? 'tag-on' : '', tenantCls: 'tag-on', storeCls: 'tag-on', tenantName: '4面ウォール', spinCls: '', capCls: first < 0 ? 'cap-go' : '', isDone: first < 0},
      wsteps: steps.map((s, k) => ({label: s[0], mark: s[1] ? '✓' : String(k + 1), cls: 'ws' + (s[1] ? ' ws-done' : k === first ? ' ws-act' : '')})),
      seenText: seen ? '最終受信 ' + fc.md(seen.at) + ' ' + fc.time(seen.at) + (seen.esp ? ' · ESP32 接続中' : ' · ESP32 未接続') : '受信の記録はまだありません',
      groupCabinet:id||'', groupCurrent:db ? (group?.name || '未割り当て') : '読み込み前',
      groupReady:!!db && !!id, groupDirty:!!db && !!id && !S.groupBusy && selected!==current,
      groupNote:S.groupNote,
      groupChoices:db ? ['', 'g1', 'g2', 'g3', 'g4'].map(gid => {
        const found = db.layout.groups.find(g => g.id === gid), on = gid === selected;
        const label = !gid ? '未割り当て' : found?.name || 'グループ ' + gid.slice(1) + '（未作成）';
        return {label, cls:'bt bt-sm'+(on?' bt-y':''), pressed:String(on),
          choose:() => { if (!this.state.groupBusy) this.setState({groupDraft:gid,groupNote:''}); }};
      }) : [],
      reloadGroups:() => { if (!this.state.groupBusy) this.loadGroups(); },
      saveGroupChoice:() => this.saveGroup(id, S.groupDraft, db),
      fields: [field('product', '商品名'), field('price', '価格（円）', 'number'), field('cap', '容量（個）', 'number'), field('th', '僅少のしきい値', 'number'),
        field('maker', '製造元'), field('model', 'モデル'), field('sn', 'シリアル番号'), field('note', 'メモ')],
      save: async () => {
        const f = this.state.form || m;
        const done = await fc.act(this, {type: 'setup', mid: id, product: f.product, price: Number(f.price), cap: Number(f.cap), th: Number(f.th),
          maker: f.maker, model: f.model, sn: f.sn, note: f.note}, id + ' の設定を保存しました');
        if (done) this.setState({form: null});
      },
    });
  }
}
