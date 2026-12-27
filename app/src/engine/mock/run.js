// Runs a mock account from its first day to the latest prices. The same start always gives the same trades,
// and anything already decided is locked: later price revisions or settings can't rewrite it.
import { snapshot, upcoming, price, dayIndex } from "../invest/market.js";
import { choose, inCash, reasons } from "../invest/model.js";
import { tradeDay } from "../day/sim.js";
import { brokerFee, convert, affordable } from "./accounts.js";
import { addMonths, onOrAfter, dayAfter } from "./calendar.js";

const firstFrom = (dates, d) => { const i = dates.findIndex((x) => x >= d); return i < 0 ? dates.length : i; };
/** Dollar price of a share on day i, from its last known price and its growth since (dividends included). */
export const level = (s, i) => s.px * Math.exp(price(s, i) - s.p[s.p.length - 1]);

/** The same money put into an S&P 500 fund on the first day, in the same account. */
function benchmark(mk, t, slip, money, i0, last) {
  const P = mk.spyPx * Math.exp(mk.spy[i0] - mk.spy[mk.spy.length - 1]), cash = money - convert(t, money), y = yearFee(t, cash), n = affordable(t, cash - y, P, slip), left = cash - y - n * P * (1 + slip + t.fxEach) - brokerFee(t, n, n * P, false);
  return Array.from({ length: Math.max(0, last - i0 + 1) }, (_, k) => left + n * P * Math.exp(mk.spy[i0 + k] - mk.spy[i0]));
}
const yearFee = (t, value) => (t.yearly ? Math.min(t.yearly.most, t.yearly.cap * value) : 0);

/** Monthly picks: buys at the first close, then reviews the list a month later, and every month after that. */
export function runPicks(mk, run, t) {
  const { dates } = mk, slip = run.slip / 1e4, cfg = { ...run.cfg, brain: "rules", money: run.money }, last = dates.length - 1, i0 = firstFrom(dates, run.from), stop = run.stopped ? firstFrom(dates, run.stopped) : Infinity;
  const costs = { broker: 0, fx: 0, slip: 0 }, out = { dates: [], value: [], bench: [], orders: [], holdings: [], costs, fills: { ...run.fills }, cash: run.money, stopped: false };
  if (i0 > last) return { ...out, state: run.stopped ? "stopped" : "waiting", next: run.from };
  const held = new Map(), byId = new Map(mk.stocks.map((s) => [s.id, s]));
  let cash = run.money - convert(t, run.money), months = 1, year = 0;
  costs.fx += run.money - cash;
  const known = (s, i) => { let k = i; while (k > i - 60 && !Number.isFinite(price(s, k))) k--; return price(s, k); };
  const worth = (h, i) => h.units * Math.exp(known(h.s, i));
  const equity = (i) => { let v = cash; for (const h of held.values()) v += worth(h, i); return v; };
  const book = (i, s, side, n, P, value, why) => {
    const fee = brokerFee(t, n, value, side < 0), fx = value * t.fxEach, sl = value * slip;
    costs.broker += fee; costs.fx += fx; costs.slip += sl; cash -= side * value + fee + fx + sl;
    out.orders.push({ date: dates[i], id: s.id, name: s.name, side, shares: n, price: P, value, fee: fee + fx + sl, why });
  };
  const sell = (i, h, part, why, P = level(h.s, i)) => {
    let n = h.shares * part; if (!t.frac && part < 1) n = Math.floor(n); if (!(n > 0)) return;
    const v = worth(h, i) * (n / h.shares), gain = v - h.paid * (n / h.shares);
    book(i, h.s, -1, n, Number.isFinite(P) ? P : v / n, v, why); out.orders.at(-1).gain = gain;
    h.units *= 1 - n / h.shares; h.paid *= 1 - n / h.shares; h.shares -= n; if (part === 1) held.delete(h.s.id);
  };
  const buy = (i, s, budget, why, P = level(s, i)) => {
    const n = affordable(t, Math.min(budget, cash), P, slip); if (!(n > 0)) return;
    const v = n * P, h = held.get(s.id) ?? { s, units: 0, shares: 0, paid: 0, since: i, p0: price(s, i), hit: false };
    book(i, s, 1, n, P, v, why); h.units += v / Math.exp(price(s, i)); h.shares += n; h.paid += v; held.set(s.id, h);
  };
  const review = (i) => {
    let plan = out.fills[dates[i]]; const say = new Map();
    if (!plan) {
      const snap = snapshot(mk, i), picks = inCash(snap, cfg) ? [] : choose(snap, cfg);
      plan = picks.map((x) => [snap.list[x.i].id, +x.w.toFixed(6), +level(snap.list[x.i], i).toPrecision(8), reasons(snap, cfg, x.i).join(", ")]);
      out.fills[dates[i]] = plan;
    }
    const y = Math.floor(dates[i] / 1e4); if (y !== year) { const f = yearFee(t, equity(i)); cash -= f; costs.broker += f; year = y; }
    const target = new Map(plan.map(([id, w, P, why]) => { say.set(id, why); return [id, { w, P }]; }));
    for (const h of [...held.values()]) if (!target.has(h.s.id)) sell(i, h, 1, plan.length ? "No longer on the list" : "The market looks weak, so it moves to cash");
    const total = equity(i), wants = [];
    for (const [id, { w, P }] of target) {
      const s = byId.get(id), h = held.get(id), now = h ? worth(h, i) : 0, aim = total * w;
      if (!s || !Number.isFinite(price(s, i))) continue;
      if (now > aim * 1.25) sell(i, h, 1 - aim / now, "Grew too large, so it trims", P);
      else if (now < aim * 0.75) wants.push([s, aim - now, now ? "Shrank, so it tops up" : say.get(id), P]);
    }
    const need = wants.reduce((a, w) => a + w[1], 0), k = need > cash ? Math.max(0, cash) / need : 1;
    for (const [s, v, why, P] of wants) buy(i, s, v * k, why, P);
    for (const h of held.values()) h.p0 = price(h.s, i);
  };
  out.dates.push(dates[Math.max(0, i0 - 1)]); out.value.push(run.money); out.bench.push(run.money);
  const first = dates[i0], end = Math.min(last, stop); let due = i0;
  for (let i = i0; i <= end; i++) {
    if (i === stop) {
      for (const h of [...held.values()]) sell(i, h, 1, "You stopped the account");
      const f = convert(t, cash); cash -= f; costs.fx += f; out.stopped = true;
    } else {
      for (const h of [...held.values()]) if (h.hit) sell(i, h, 1, "Stop loss: it had fallen too far the day before");
      if (i === due) { review(i); do due = firstFrom(dates, addMonths(first, months++)); while (due <= i); }
      if (cfg.stop) for (const h of held.values()) if (Math.exp(known(h.s, i) - h.p0) <= 1 - cfg.stop / 100) h.hit = true;
    }
    out.dates.push(dates[i]); out.value.push(equity(i));
  }
  out.bench.push(...benchmark(mk, t, slip, run.money, i0, end));
  out.cash = cash;
  out.holdings = [...held.values()].map((h) => { const v = worth(h, end); return { id: h.s.id, name: h.s.name, sector: h.s.sector, shares: h.shares, value: v, price: v / h.shares, paid: h.paid, gain: v - h.paid, path: Array.from({ length: end - h.since + 1 }, (_, k) => known(h.s, h.since + k)) }; }).sort((a, b) => b.value - a.value);
  out.state = out.stopped ? "stopped" : "running";
  out.next = run.stopped ? onOrAfter(run.stopped) : onOrAfter(addMonths(first, months - 1));
  out.tomorrow = dayAfter(dates[last]);
  return out;
}
/** What it would buy at the next close, given everything known now. */
export function planned(mk, run) {
  const cfg = { ...run.cfg, brain: "rules", money: run.money }, snap = upcoming(mk);
  if (inCash(snap, cfg)) return [];
  return choose(snap, cfg).map((x) => ({ id: snap.list[x.i].id, name: snap.list[x.i].name, w: x.w, price: level(snap.list[x.i], mk.dates.length - 1), why: reasons(snap, cfg, x.i).join(", ") }));
}

const r5 = (x) => +x.toPrecision(7);
/** A day-trading rule on one share or fund. Everything is sold by the close, so each day stands alone. */
export function runDay(mk, sessions, run, t, rule, p) {
  const slip = run.slip / 1e4, costs = { broker: 0, fx: 0, slip: 0 }, days = { ...run.days }, out = { dates: [], value: [], bench: [], orders: [], holdings: [], costs, days, missing: 0 };
  const acct = { ...run.acct, money: 1, lev: 1, cost: run.slip, side: t.short ? run.acct.side : "long" }, lastDay = sessions.at(-1).date, end = run.stopped ? Math.min(lastDay, dayBefore(sessions, run.stopped)) : lastDay;
  for (let k = 0; k < sessions.length; k++) {
    const s = sessions[k]; if (s.date < run.from || s.date > end || days[s.date]) continue;
    days[s.date] = tradeDay(s, sessions.slice(Math.max(0, k - 40), k), rule, p, acct).trades.map((x) => [x.side, +x.size.toFixed(5), r5(x.entry), r5(x.exit), x.why, x.whyOut, s.t[x.i], x.whenOut === "close" ? s.end : s.t[x.j]]);
  }
  const list = Object.keys(days).map(Number).filter((d) => d >= run.from && d <= end).sort((a, b) => a - b), i0 = firstFrom(mk.dates, run.from);
  if (!list.length) return { ...out, cash: run.money, state: run.stopped ? "stopped" : "waiting", next: run.from };
  // Trading days that fell out of the price files before this account was next opened.
  out.missing = mk.dates.filter((d) => d >= run.from && d < list.at(-1) && !days[d]).length;
  let eq = run.money - convert(t, run.money), year = 0; costs.fx += run.money - eq;
  out.dates.push(mk.dates[Math.max(0, i0 - 1)]); out.value.push(run.money);
  for (const d of list) {
    const y = Math.floor(d / 1e4); if (y !== year && days[d].length) { const f = yearFee(t, eq); eq -= f; costs.broker += f; year = y; }
    const open = eq;
    for (const [side, size, a, b, why, whyOut, m0, m1] of days[d]) {
      let n = (size * eq) / a; const top = affordable(t, eq, a, slip); n = Math.min(n, top); if (!t.frac || side < 0) n = Math.floor(n + 1e-9);
      if (!(n > 0)) continue;
      const A = n * a, B = n * b, fee = brokerFee(t, n, A, side < 0) + brokerFee(t, n, B, side > 0), fx = (A + B) * t.fxEach, sl = (A + B) * slip, gross = side * (B - A);
      costs.broker += fee; costs.fx += fx; costs.slip += sl; eq = Math.max(0, eq + gross - fee - fx - sl);
      out.orders.push({ date: d, id: run.sym, side, shares: n, price: a, exit: b, value: A, gross, fee: fee + fx + sl, gain: gross - fee - fx - sl, why, whyOut, m0, m1 });
    }
    out.dates.push(d); out.value.push(eq); out.today = eq - open;
  }
  const last = Math.max(i0, dayIndex(mk.dates, end)), at = new Map(benchmark(mk, t, slip, run.money, i0, last).map((v, k) => [mk.dates[i0 + k], v])); let v = run.money;
  out.bench = out.dates.map((d, i) => (i ? (v = at.get(d) ?? v) : run.money));
  out.state = run.stopped && dayAfter(lastDay) >= run.stopped ? "stopped" : "running";
  if (out.state === "stopped") { const f = convert(t, eq); eq -= f; costs.fx += f; out.value[out.value.length - 1] = eq; }
  out.cash = eq; out.next = dayAfter(lastDay); out.tomorrow = out.next;
  return out;
}
function dayBefore(sessions, d) { let x = 0; for (const s of sessions) if (s.date < d) x = s.date; return x; }

/** Yearly drag of costs and the plain figures every screen shows. */
export function totals(r, money) {
  const end = r.value.at(-1) ?? money, costs = r.costs.broker + r.costs.fx + r.costs.slip; let peak = money, dd = 0;
  for (const v of r.value) { peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); }
  return { end, gain: end - money, ret: end / money - 1, bench: (r.bench.at(-1) ?? money) - money, costs, before: end - money + costs, dd };
}
