class Component extends DCLogic {
  constructor(...a) { super(...a); this.state = {d: null, sel: 0, rtab: 'slip', amount: '', clock: '', note: ''}; }
  componentDidMount() { fc.attach(this); }
  componentWillUnmount() { fc.detach(this); }
  renderVals() {
    const S = this.state, d = S.d || {machines: {}, units: {}, log: [], seen: {}, now: Date.now()};
    const ids = Object.keys(d.units), month = fc.month(d.now), mo = Number(month.slice(5));
    const nd = new Date(Date.UTC(Number(month.slice(0, 4)), mo, 0)).getUTCDate();
    const sales = fc.sales(d).filter((e) => fc.month(e.at) === month);
    const collects = d.log.filter((e) => e.type === 'collect');
    const settled = (id) => d.log.find((e) => e.mid === id && e.type === 'settle' && e.month === month);
    const due = (id) => fc.sales(d).filter((e) => e.mid === id && e.pay === 'cash' && !e.collected);
    const id = ids[S.sel], mine = sales.filter((e) => e.mid === id);
    const diffOf = (e) => { const c = collects.find((x) => x.n === e.collected); return c ? c.diff : 0; };
    const status = (i) => settled(i) ? ['精算済み', 'chip c-ok'] : due(i).length ? ['未集金', 'chip c-low'] : ['未精算', 'chip'];
    const tenants = ids.map((i, k) => ({name: i + ' ' + d.units[i].pos, plan: d.machines[i].product, sales: fc.yen(fc.sum(sales.filter((e) => e.mid === i), 'amt')), on: S.sel === k,
      cls: 'tn' + (S.sel === k ? ' tn-on' : '') + (settled(i) ? ' tn-done' : ''), stLabel: status(i)[0], stCls: status(i)[1], pick: () => this.setState({sel: k, rtab: 'slip', note: ''})}));
    const grid = ids.map((i, r) => ({id: i, dl: r * 16, cells: Array.from({length: nd}, (_, k) => {
      const day = month + '-' + String(k + 1).padStart(2, '0'), list = sales.filter((e) => e.mid === i && fc.day(e.at) === day);
      const label = i + ' ' + mo + '/' + (k + 1);
      if (!list.length) return {cls: 'cell c-n', tip: label + ' · 販売記録なし'};
      if (list.some((e) => e.pay === 'cash' && !e.collected)) return {cls: 'cell', tip: label + ' · 未集金'};
      if (list.some((e) => e.pay === 'cash' && diffOf(e))) return {cls: 'cell c-d', tip: label + ' · 集金額に差異'};
      return {cls: 'cell c-m', tip: label + ' · 一致 ' + fc.yen(fc.sum(list, 'amt'))};
    })}));
    const last = collects.find((e) => e.mid === id);
    const diffs = collects.filter((e) => e.mid === id && e.diff && fc.month(e.at) === month);
    const total = fc.sum(mine, 'amt'), expected = id ? fc.sum(due(id), 'amt') : 0;
    const done = id ? settled(id) : null;
    const history = d.log.filter((e) => e.type === 'settle').map((e) => ({name: e.mid + ' ' + d.units[e.mid].pos, month: Number(e.month.slice(5)) + '月', at: fc.md(e.at), net: fc.yen(e.amt), cls: 'hrow'}));
    const today = Number(fc.day(d.now).slice(8));
    return Object.assign(fc.header(this), {
      monthLabel: month.slice(0, 4) + '年' + mo + '月', nd, openCount: ids.filter((i) => !settled(i)).length, tenantCount: ids.length,
      settledYen: fc.yen(fc.sum(d.log.filter((e) => e.type === 'settle' && e.month === month), 'amt')), settleBump: '', tenants,
      t: {name: id ? id + ' ' + d.units[id].pos : '', plan: id ? d.machines[id].product : '', sales: fc.yen(total),
        cash: fc.yen(fc.sum(mine.filter((e) => e.pay === 'cash'), 'amt')), other: fc.yen(fc.sum(mine.filter((e) => e.pay !== 'cash'), 'amt')),
        stLabel: id ? status(id)[0] : '', stCls: id ? status(id)[1] : 'chip', settled: !!done},
      total: fc.sum(mine, 'qty'), matched: fc.sum(mine.filter((e) => e.pay !== 'cash' || e.collected), 'qty'), diff: diffs.length,
      noneCount: grid.reduce((a, r) => a + r.cells.slice(0, today).filter((c) => c.cls === 'cell c-n').length, 0),
      dayBump: '', grid, days: Array.from({length: nd}, (_, k) => ({label: k === 0 || k === nd - 1 || (k + 1) % 5 === 0 && k < nd - 2 ? String(k + 1) : '', cls: 'dh'})),
      expected: fc.yen(expected), amount: S.amount, onAmount: (e) => this.setState({amount: e.target.value}),
      collect: async () => {
        if (S.amount === '') { this.setState({note: '回収した金額を入力してください'}); return; }
        const diff = Number(S.amount) - expected;
        if (await fc.act(this, {type: 'collect', mid: id, amount: Number(S.amount)}, diff ? '集金を登録しました。差額 ' + fc.yen(diff) : '集金を登録しました。一致しています')) this.setState({amount: ''});
      },
      slipTabCls: 'tab' + (S.rtab === 'slip' ? ' tab-on' : ''), histTabCls: 'tab' + (S.rtab === 'hist' ? ' tab-on' : ''),
      isSlip: S.rtab === 'slip', isHist: S.rtab === 'hist', showSlip: () => this.setState({rtab: 'slip'}), showHist: () => this.setState({rtab: 'hist'}), slipCls: '',
      slipMatch: last ? '前回の差額 ' + fc.yen(last.diff) : '集金の記録なし',
      showDiffs: diffs.length > 0, diffs: diffs.map((e) => ({a: fc.md(e.at) + ' 集金 ' + fc.yen(e.amount), b: '計算 ' + fc.yen(e.expected) + ' · 差額 ' + fc.yen(e.diff)})),
      canConfirm: !!id && !done, confirm: () => fc.act(this, {type: 'settle', mid: id, month}, mo + '月の精算を確定しました'),
      history,
    });
  }
}
