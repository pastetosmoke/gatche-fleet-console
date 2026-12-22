class Component extends DCLogic {
  constructor(...a) { super(...a); this.state = {d: null, cur: 0, left: '', clock: '', note: ''}; }
  componentDidMount() { fc.attach(this); }
  componentWillUnmount() { fc.detach(this); }
  renderVals() {
    const S = this.state, d = S.d || {machines: {}, units: {}, log: [], seen: {}, now: Date.now()};
    const ids = Object.keys(d.units), COLOR = fc.COLOR;
    const need = (m) => m.stock === null || m.stock < m.cap;
    const lack = (m) => m.cap - (m.stock || 0);
    const low = (m) => m.stock !== null && m.stock <= m.th;
    const stops = ids.map((id, i) => {
      const m = d.machines[id], on = S.cur === i, full = !need(m);
      return {store: d.units[id].pos, mid: id, on, bring: lack(m), cls: 'stop' + (on ? ' stop-on' : '') + (full ? ' stop-done' : ''),
        mark: full ? '✓' : String(i + 1), stLabel: m.stock === null ? '未登録' : full ? '満杯' : low(m) ? '僅少' : '残あり',
        stCls: 'chip' + (full ? ' c-ok' : low(m) ? ' c-low' : ''),
        dots: [{cls: full ? 'dot-on' : low(m) ? 'dot-low' : ''}], pick: () => this.setState({cur: i, left: '', note: ''})};
    });
    const id = ids[S.cur], m = id ? d.machines[id] : null;
    const lastFill = m && d.log.find((e) => e.mid === id && e.type === 'restock');
    const lanes = !m ? [] : [{
      name: m.product, color: COLOR[id], stock: m.stock === null ? '—' : m.stock, cap: m.cap, bring: lack(m),
      pct: Math.round(100 * (m.stock || 0) / m.cap), thPct: Math.round(100 * m.th / m.cap), fromPct: Math.round(100 * (m.stock || 0) / m.cap),
      tag: m.stock === null ? '未登録' : low(m) ? '僅少' : need(m) ? '残あり' : '満杯', tagCls: 'chip' + (low(m) ? ' c-low' : need(m) ? '' : ' c-ok'),
      cls: 'ln' + (need(m) ? ' ln-next' : ' ln-done'), todo: need(m), done: !need(m), at: lastFill ? fc.time(lastFill.at) : '',
      last: lastFill ? '前回の補充 ' + fc.md(lastFill.at) + ' ' + lastFill.qty + '個' : '補充の記録はまだありません',
      fill: () => fc.act(this, {type: 'restock', mid: id, qty: lack(m)}, id + ' の補充を登録しました'),
    }];
    const bag = {};
    ids.forEach((i) => {
      const x = d.machines[i];
      const row = bag[x.product] = bag[x.product] || {name: x.product, color: COLOR[i], left: 0, total: 0};
      row.left += lack(x);
      row.total += x.cap;
    });
    return Object.assign(fc.header(this), {
      needLanes: ids.filter((i) => low(d.machines[i])).length, needMachines: ids.filter((i) => need(d.machines[i])).length, stopTotal: ids.length,
      bagLeft: ids.reduce((a, i) => a + lack(d.machines[i]), 0), bagAll: ids.reduce((a, i) => a + d.machines[i].cap, 0),
      doneLanes: ids.filter((i) => !need(d.machines[i])).length, allLanes: ids.length, bagBump: '', stops, curNo: S.cur + 1,
      cur: {store: id ? d.units[id].pos : '', mid: id || '', lanes, price: m ? fc.yen(m.price) : ''},
      left: S.left, onLeft: (e) => this.setState({left: e.target.value}),
      count: async () => {
        if (!id || S.left === '') { this.setState({note: '数えた残数を入力してください'}); return; }
        const sold = m.stock === null ? 0 : Math.max(0, m.stock - Number(S.left));
        if (await fc.act(this, {type: 'count', mid: id, left: Number(S.left)}, sold ? '残数を登録し、' + sold + '個の販売（現金）を記録しました' : '残数を登録しました')) this.setState({left: ''});
      },
      next: () => {
        const n = ids.findIndex((i, k) => k !== S.cur && need(d.machines[i]));
        this.setState({cur: n < 0 ? (S.cur + 1) % ids.length : n, left: '', note: ''});
      },
      print: () => window.print(),
      bag: Object.values(bag).map((b) => ({name: b.name, color: b.color, left: b.left, total: b.total, pct: Math.round(100 * b.left / b.total), cls: 'bag-row' + (b.left ? '' : ' bag-zero'), bump: ''})),
    });
  }
}
