class Component extends DCLogic {
  constructor(...a) { super(...a); this.state = {d: null, sel: null, filter: 'all', q: '', clock: '', note: ''}; }
  componentDidMount() { fc.attach(this); }
  componentWillUnmount() { fc.detach(this); }
  renderVals() {
    const S = this.state, d = S.d || {machines: {}, units: {}, log: [], seen: {}, now: Date.now()};
    const ids = Object.keys(d.units), today = fc.day(d.now);
    const sales = fc.sales(d), todays = sales.filter((e) => fc.day(e.at) === today);
    const low = (m) => m.stock !== null && m.stock <= m.th;
    const stOf = (id) => !fc.online(d, id) ? 'off' : low(d.machines[id]) ? 'low' : 'ok';
    const LABEL = {ok: '稼働中', low: '在庫僅少', off: '通信なし'};
    const COLOR = fc.COLOR;
    const open = (id) => () => this.setState({sel: id});
    const vm = ids.map((id, i) => {
      const m = d.machines[id], st = stOf(id), mine = todays.filter((e) => e.mid === id), dot = m.stock ? COLOR[id] : 'transparent';
      const hit = (S.filter === 'all' || S.filter === st) && (!S.q || id.toLowerCase().includes(S.q.trim().toLowerCase()));
      return {id, st, color: COLOR[id], cls: 's-' + st + (hit ? '' : ' dim') + (S.sel === id ? ' sel' : ''),
        badge: {ok: '', low: '!', off: '?'}[st], badgeCls: st === 'ok' ? 'b-none' : 'b-' + st,
        coinCls: '', sqCls: '', amt: fc.yen(fc.sum(mine, 'amt')), d0: dot, d1: dot, d2: dot, delay: (-(i * .37)).toFixed(2) + 's',
        aria: id + ' ' + d.units[id].pos + ' ' + LABEL[st], open: open(id)};
    });
    const total = fc.sum(todays, 'amt');
    const tasks = [];
    const task = (kind, chip, title, sub, label, go) => tasks.push({chip, cls: 'chip ' + kind, title, sub, label, go});
    ids.forEach((id) => {
      const m = d.machines[id], u = d.units[id], seen = d.seen[id];
      if (!fc.online(d, id)) task('c-off', '通信', id + ' が通信していません', u.pos + ' · ' + (seen ? '最終受信 ' + fc.md(seen.at) + ' ' + fc.time(seen.at) : '受信の記録なし'), '機体を開く', open(id));
      if (m.stock === null) task('c-low', '在庫', id + ' の在庫が未登録', u.pos + ' · 数えて登録してください', '在庫・補充へ', () => { location.href = '/restock'; });
      else if (low(m)) task('c-low', '在庫', id + ' の在庫が僅少', u.pos + ' · 残り ' + m.stock + '（しきい値 ' + m.th + '）', '在庫・補充へ', () => { location.href = '/restock'; });
      const due = sales.filter((e) => e.mid === id && e.pay === 'cash' && !e.collected);
      if (due.length) task('c-err', '集金', id + ' の未集金 ' + fc.yen(fc.sum(due, 'amt')), u.pos + ' · 集金額を登録して突合', '精算・突合へ', () => { location.href = '/settle'; });
    });
    const feed = d.log.slice(0, 12).map((e) => {
      const l = fc.line(e);
      return {a: e.mid + ' ' + l.title, b: l.detail, tm: fc.md(e.at) + ' ' + fc.time(e.at), g: l.mark, bg: l.color, pi: 'pi-none', cls: 'fd'};
    });
    const count = (st) => vm.filter((m) => m.st === st).length;
    const filters = [['all', '全機体', vm.length], ['off', '通信なし', count('off')], ['low', '在庫僅少', count('low')]].map((f) => ({
      label: f[1], n: f[2], on: S.filter === f[0], cls: 'fchip' + (S.filter === f[0] ? ' fchip-on' : ''), pick: () => this.setState({filter: f[0]})}));
    const id = S.sel && d.machines[S.sel] ? S.sel : ids[0];
    const m = d.machines[id] || {stock: null, cap: 1, th: 0, product: '', price: 0};
    const u = d.units[id] || {pos: '', ip: ''}, seen = d.seen[id];
    const week = [6, 5, 4, 3, 2, 1, 0].map((k) => {
      const at = d.now - k * 86400000;
      return {d: k ? fc.md(at) : '今日', v: fc.sum(sales.filter((e) => e.mid === id && fc.day(e.at) === fc.day(at)), 'amt'), op: k ? .45 : 1};
    });
    const max = Math.max(1, ...week.map((w) => w.v));
    const mine = d.log.filter((e) => e.mid === id).slice(0, 4).map((e) => { const l = fc.line(e); return {tm: fc.time(e.at), a: l.title, b: l.detail}; });
    const st = d.machines[id] ? stOf(id) : 'off';
    return Object.assign(fc.header(this), fc.odometer(total), {
      cnt: fc.sum(todays, 'qty'), salesBump: '', lowBump: '',
      upCount: vm.length - count('off'), allCount: vm.length, lowLanes: ids.filter((i) => low(d.machines[i])).length, errCount: count('off'),
      tasks, taskCount: tasks.length, noTask: !!S.d && !tasks.length,
      filters, stores: S.d ? [{n: '4面ウォール', c: '#FF6257', today: fc.yen(total), bump: '', machines: vm}] : [], feed,
      onQ: (e) => this.setState({q: e.target.value}),
      hasSel: !!S.sel, close: () => this.setState({sel: null}),
      csv: () => fc.csv('machines.csv', [['機体', '位置', '状態', '在庫', '本日売上']].concat(ids.map((i) => [i, d.units[i].pos, LABEL[stOf(i)], d.machines[i].stock ?? '未登録', fc.sum(todays.filter((e) => e.mid === i), 'amt')]))),
      sel: {
        id, store: '4面ウォール · ' + u.pos, sqCls: '', bigCls: 's-' + st, chipCls: 'chip c-' + st, stLabel: LABEL[st], conn: fc.online(d, id) ? 'オンライン' : '通信なし',
        today: fc.yen(week[6].v), last: seen ? fc.md(seen.at) + ' ' + fc.time(seen.at) : '—',
        sync: seen && seen.sha256 ? '配信中 ' + seen.sha256.slice(0, 8) : '割当なし', board: seen && seen.esp ? 'ESP32 接続中' : 'ESP32 未接続',
        model: m.model || '未登録', link: 'Android端末（IP末尾 ' + u.ip + '）',
        product: m.product, price: fc.yen(m.price), stock: m.stock === null ? '未登録' : m.stock + ' / ' + m.cap,
        pct: m.stock === null ? 0 : Math.round(100 * m.stock / m.cap),
        week: week.map((w) => ({d: w.d, pct: Math.round(100 * w.v / max), op: w.op, tip: fc.yen(w.v)})),
        events: mine.length ? mine : [{tm: '—', a: '記録はまだありません', b: ''}],
      },
    });
  }
}
