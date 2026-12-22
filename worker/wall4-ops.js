// Stock, sales and collection records for the four cabinets. They have no sales wiring,
// so everything except the heartbeat is what an operator counted and entered.
import { DurableObject } from "cloudflare:workers";
export const UNITS = {
  "M-33": {pos: "左上", ip: ".207"}, "M-34": {pos: "右上", ip: ".214"},
  "M-32": {pos: "左下", ip: ".202"}, "M-31": {pos: "右下", ip: ".136"},
};
const PAY = ["cash", "cr", "ic", "em", "qr", "un"], LOG_MAX = 1500;
const json = (status, body) => new Response(JSON.stringify(body), {status,
  headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"}});
const text = (v, n = 40) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max ? v : null;
const blank = () => ({seq: 0, log: [], machines: Object.fromEntries(Object.keys(UNITS).map(id =>
  [id, {product: "未設定の商品", price: 300, cap: 30, th: 8, stock: null, maker: "", model: "", sn: "", note: ""}]))});

/** Applies one operator action to the document. Returns an error code or null. */
export function apply(doc, a, now) {
  if (a.type === "refund") {
    const sale = doc.log.find(e => e.n === a.n && e.type === "sale" && !e.refunded);
    if (!sale) return "no_such_sale";
    sale.refunded = {at: now, reason: text(a.reason) || "その他"};
    return null;
  }
  const m = doc.machines[a.mid];
  if (!m || !Object.hasOwn(doc.machines, a.mid)) return "unknown_machine";
  const add = entry => {
    doc.log.unshift({n: ++doc.seq, at: now, mid: a.mid, product: m.product, ...entry});
    doc.log.length = Math.min(doc.log.length, LOG_MAX);
  };
  if (a.type === "setup") {
    const price = int(a.price, 0, 100000), cap = int(a.cap, 1, 999), th = int(a.th, 0, 999);
    if (price === null || cap === null || th === null) return "invalid_number";
    Object.assign(m, {product: text(a.product) || "未設定の商品", price, cap, th, maker: text(a.maker),
      model: text(a.model), sn: text(a.sn), note: text(a.note, 200)});
    if (m.stock !== null) m.stock = Math.min(m.stock, cap);
    add({type: "setup"});
    return null;
  }
  if (a.type === "restock") {
    const qty = int(a.qty, 1, 999);
    if (qty === null || (m.stock || 0) + qty > m.cap) return "over_capacity";
    m.stock = (m.stock || 0) + qty;
    add({type: "restock", qty});
    return null;
  }
  if (a.type === "count") {
    const left = int(a.left, 0, m.cap);
    if (left === null) return "invalid_number";
    // Capsules missing since the last record are cash sales; extra ones are a correction.
    if (m.stock !== null && left < m.stock) add({type: "sale", qty: m.stock - left, amt: (m.stock - left) * m.price, pay: "cash", by: "count"});
    else add({type: "adjust", qty: left - (m.stock || 0)});
    m.stock = left;
    return null;
  }
  if (a.type === "sale") {
    const qty = int(a.qty, 1, 999);
    if (qty === null || !PAY.includes(a.pay)) return "invalid_sale";
    if (m.stock !== null && qty > m.stock) return "over_stock";
    if (m.stock !== null) m.stock -= qty;
    add({type: "sale", qty, amt: qty * m.price, pay: a.pay, by: "entry"});
    return null;
  }
  if (a.type === "collect") {
    const amount = int(a.amount, 0, 10000000);
    if (amount === null) return "invalid_number";
    const open = doc.log.filter(e => e.mid === a.mid && e.type === "sale" && e.pay === "cash" && !e.collected && !e.refunded);
    const expected = open.reduce((s, e) => s + e.amt, 0);
    add({type: "collect", amount, expected, diff: amount - expected});
    for (const e of open) e.collected = doc.seq;
    return null;
  }
  if (a.type === "settle") {
    if (!/^\d{4}-\d{2}$/.test(a.month || "")) return "invalid_month";
    const month = e => new Date(e.at + 9 * 3600000).toISOString().slice(0, 7);
    if (doc.log.some(e => e.mid === a.mid && e.type === "settle" && e.month === a.month)) return "already_settled";
    const sales = doc.log.filter(e => e.mid === a.mid && e.type === "sale" && !e.refunded && month(e) === a.month);
    if (sales.some(e => e.pay === "cash" && !e.collected)) return "uncollected_cash";
    add({type: "settle", month: a.month, amt: sales.reduce((s, e) => s + e.amt, 0), qty: sales.reduce((s, e) => s + e.qty, 0)});
    return null;
  }
  return "unknown_action";
}

export class OpsStore extends DurableObject {
  async fetch(request) {
    const s = this.ctx.storage, path = new URL(request.url).pathname;
    const doc = await s.get("doc") || blank();
    const view = async () => {
      const seen = {};
      for (const id of Object.keys(UNITS)) seen[id] = await s.get("seen:" + id) || null;
      return {ok: true, now: Date.now(), units: UNITS, machines: doc.machines, log: doc.log, seen};
    };
    if (path.startsWith("/seen/")) {
      const id = path.slice(6);
      if (!UNITS[id]) return json(404, {ok: false});
      const change = await request.json(), prior = await s.get("seen:" + id) || {};
      await s.put("seen:" + id, {...prior, ...change, at: Date.now()});
      return json(200, {ok: true});
    }
    if (path === "/act") {
      let action;
      try { action = await request.json(); } catch { return json(400, {ok: false, error: "invalid_json"}); }
      const error = apply(doc, action || {}, Date.now());
      if (error) return json(409, {ok: false, error});
      await s.put("doc", doc);
    }
    return json(200, await view());
  }
}
