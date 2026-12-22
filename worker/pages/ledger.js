class Component extends DCLogic {
  constructor(...a) { super(...a); this.state = {d: null, tab: 'day', txTab: 'all', q: '', refund: null, reason: '排出失敗', mid: 'M-33', qty: 1, pay: 'cash', clock: '', note: ''}; }
  componentDidMount() { fc.attach(this); }
  componentWillUnmount() { fc.detach(this); }
  renderVals() {
    const S = this.state, d = S.d || {machines: {}, units: {}, log: [], seen: {}, now: Date.now()};
    const sales = fc.sales(d), DAY = 86400000, sum = (l) => fc.sum(l, 'amt');
    const onDay = (at) => sales.filter((e) => fc.day(e.at) === fc.day(at));
    const todays = onDay(d.now), total = sum(todays), qty = fc.sum(todays, 'qty');
    const tabs = [['day', '日次'], ['week', '週次'], ['month', '月次'], ['machine', '機体別'], ['product', '商品別'], ['pay', '決済別']].map((t) => ({
      label: t[1], on: S.tab === t[0], cls: 'tab' + (S.tab === t[0] ? ' tab-on' : ''), pick: () => this.setState({tab: t[0]})}));
    const isV = ['day', 'week', 'month'].includes(S.tab), isH = S.tab === 'machine' || S.tab === 'product';
    let cols = [], ticks = [], rows = [], chTitle = '', chSub = '';
    if (isV) {
      let buckets = [];
      if (S.tab === 'day') {
        buckets = Array.from({length: 30}, (_, k) => { const at = d.now - (29 - k) * DAY; return {name: fc.md(at), v: sum(onDay(at))}; });
        chTitle = '売上トレンド 30日間'; chSub = '右端が今日';
      } else if (S.tab === 'week') {
        const dow = (new Date(d.now + 9 * 3600000).getUTCDay() + 6) % 7;
        buckets = Array.from({length: 8}, (_, k) => {
          const start = d.now - (dow + (7 - k) * 7) * DAY, days = Array.from({length: 7}, (_, i) => fc.day(start + i * DAY));
          return {name: fc.md(start) + '週', v: sum(sales.filter((e) => days.includes(fc.day(e.at))))};
        });
        chTitle = '週次の売上 8週間'; chSub = '月曜はじまり。右端が今週';
      } else {
        const now = new Date(d.now + 9 * 3600000);
        buckets = Array.from({length: 6}, (_, k) => {
          const key = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - k), 1)).toISOString().slice(0, 7);
          return {name: Number(key.slice(5)) + '月', v: sum(sales.filter((e) => fc.month(e.at) === key))};
        });
        chTitle = '月次レポート 6か月'; chSub = '右端が今月';
      }
      // round the axis up to 4 even steps
      const peak = Math.max(1000, ...buckets.map((b) => b.v)), step = Math.ceil(peak / 4 / 100) * 100, top = step * 4;
      ticks = [0, 1, 2, 3, 4].map((k) => ({pct: (25 * k).toFixed(2), label: Number(step * k).toLocaleString('en-US')}));
      const last = buckets.length - 1;
      cols = buckets.map((b, k) => ({pct: (100 * b.v / top).toFixed(2), tip: b.name + '  ' + fc.yen(b.v), dl: k * 14, cls: 'col' + (k === last ? ' col-on' : ''),
        lb: k === last, lbText: fc.yen(b.v), x: S.tab !== 'day' || (last - k) % 7 === 0 ? b.name : ''}));
    }
    if (isH) {
      const key = S.tab === 'machine' ? (e) => e.mid + ' ' + d.units[e.mid].pos : (e) => e.product;
      const by = {};
      todays.forEach((e) => { by[key(e)] = (by[key(e)] || 0) + e.amt; });
      const list = Object.entries(by).sort((a, b) => b[1] - a[1]), top = Math.max(1, ...list.map((r) => r[1]));
      rows = list.map((r, k) => ({name: r[0], val: fc.yen(r[1]), note: '', pct: (100 * r[1] / top).toFixed(1), cls: '', dl: k * 40, tip: r[0] + ' ' + fc.yen(r[1])}));
      chTitle = S.tab === 'machine' ? '機体別の売上（本日）' : '商品別の売上（本日）'; chSub = rows.length ? '売上の多い順' : '本日の販売記録はまだありません';
    }
    if (S.tab === 'pay') { chTitle = '決済種別の内訳（本日）'; chSub = '登録した種別で集計'; }
    const icon = (k) => k === 'cash' ? 'un' : k;
    const payRows = Object.keys(fc.PAY).map((k) => ({k, list: todays.filter((e) => e.pay === k)}));
    const segs = payRows.filter((r) => r.list.length);
    const pay = {
      segs: segs.map((r, k) => ({y: sum(r.list), c: fc.PAY[r.k][1], tip: fc.PAY[r.k][0] + ' ' + fc.yen(sum(r.list)),
        r: [!k, k === segs.length - 1, k === segs.length - 1, !k].map((b) => b ? '4px' : '0').join(' ')})),
      rows: payRows.map((r) => ({pi: 'pi pi-' + icon(r.k), name: fc.PAY[r.k][0], brands: r.k === 'cash' ? '在庫の減りから計算した分を含む' : '手入力の分',
        amt: fc.yen(sum(r.list)), n: r.list.length, pct: total ? Math.round(100 * sum(r.list) / total) : 0})),
    };
    const all = d.log.filter((e) => e.type === 'sale'), q = S.q.trim().toLowerCase();
    const listed = all.filter((e) => (S.txTab === 'all' || (S.txTab === 'sale' && !e.refunded) || (S.txTab === 'refund' && e.refunded))
      && (!q || ('s-' + e.n).includes(q) || e.mid.toLowerCase().includes(q))).slice(0, 100);
    const txs = listed.map((e) => ({tm: fc.time(e.at), day: fc.md(e.at), mid: e.mid, item: e.product + ' ×' + e.qty, amt: fc.yen(e.amt),
      pi: 'pi pi-s pi-' + icon(e.pay), payName: fc.PAY[e.pay][0], id: ' · S-' + e.n + (e.by === 'count' ? ' · 残数から計算' : ' · 手入力'),
      st: e.refunded ? '返金済み' : '成功', stCls: 'chip' + (e.refunded ? '' : ' c-ok'), canRefund: !e.refunded, refDone: !!e.refunded,
      refNote: e.refunded ? '理由：' + e.refunded.reason + ' · ' + fc.md(e.refunded.at) + ' ' + fc.time(e.refunded.at) + ' に記録' : '',
      cls: 'tx' + (e.refunded ? ' tx-ref' : ''), refund: () => this.setState({refund: e.n})}));
    const txTabs = [['all', '全て'], ['sale', '売上'], ['refund', '返金']].map((t) => ({label: t[1], on: S.txTab === t[0],
      cls: 'tab' + (S.txTab === t[0] ? ' tab-on' : ''), pick: () => this.setState({txTab: t[0]})}));
    const rf = all.find((e) => e.n === S.refund);
    const lastWeek = sum(onDay(d.now - 7 * DAY)), wow = lastWeek ? (total / lastWeek - 1) * 100 : null;
    const refunds = all.filter((e) => e.refunded && fc.day(e.refunded.at) === fc.day(d.now));
    return Object.assign(fc.header(this), fc.odometer(total), {
      cnt: qty, avg: fc.yen(qty ? Math.round(total / qty) : 0), saleBump: '', misBump: '', misCount: d.log.filter((e) => e.type === 'collect' && e.diff).length,
      refundYen: fc.yen(sum(refunds)), refundCnt: refunds.length,
      yday: fc.yen(sum(onDay(d.now - DAY))), wow: wow === null ? '—' : (wow >= 0 ? '▲ +' : '▼ ') + wow.toFixed(1) + '%',
      month: fc.yen(sum(sales.filter((e) => fc.month(e.at) === fc.month(d.now)))),
      tabs, chTitle, chSub, chCls: 'chA', isV, isH, isP: S.tab === 'pay', ticks, cols, rows, pay,
      txTabs, txs, txEmpty: !txs.length, onQ: (e) => this.setState({q: e.target.value}),
      csv: () => fc.csv('sales.csv', [['取引ID', '日付', '時刻', '機体', '商品', '個数', '金額', '決済', '返金理由']].concat(all.map((e) =>
        ['S-' + e.n, fc.day(e.at), fc.time(e.at), e.mid, e.product, e.qty, e.amt, fc.PAY[e.pay][0], e.refunded ? e.refunded.reason : '']))),
      mids: Object.keys(d.units).map((i) => ({id: i, label: i + ' ' + d.units[i].pos})), mid: S.mid, onMid: (e) => this.setState({mid: e.target.value}),
      qty: S.qty, onQty: (e) => this.setState({qty: e.target.value}),
      pays: Object.keys(fc.PAY).map((k) => ({id: k, label: fc.PAY[k][0]})), payKey: S.pay, onPay: (e) => this.setState({pay: e.target.value}),
      record: () => fc.act(this, {type: 'sale', mid: S.mid, qty: Number(S.qty), pay: S.pay}, '販売を記録しました'),
      reasons: ['排出失敗', '二重決済', 'その他'].map((r) => ({label: r, on: S.reason === r, cls: 'rsn' + (S.reason === r ? ' rsn-on' : ''), pick: () => this.setState({reason: r})})),
      hasRefund: !!rf, rf: rf ? {id: 'S-' + rf.n, amt: fc.yen(rf.amt), mid: rf.mid, item: rf.product + ' ×' + rf.qty, pay: fc.PAY[rf.pay][0]} : {id: '', amt: '', mid: '', item: '', pay: ''},
      cancelRefund: () => this.setState({refund: null}),
      doRefund: async () => { await fc.act(this, {type: 'refund', n: S.refund, reason: S.reason}, '返金を記録しました'); this.setState({refund: null}); },
    });
  }
}
