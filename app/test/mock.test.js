import test from "node:test";
import assert from "node:assert/strict";
import { openMarket, snapshot, upcoming } from "../src/engine/invest/market.js";
import { DEFAULTS, choose } from "../src/engine/invest/model.js";
import { runPicks, runDay, planned, level, totals } from "../src/engine/mock/run.js";
import { ACCOUNTS, OWN, terms, brokerFee, affordable, convert } from "../src/engine/mock/accounts.js";
import { nextSession, addMonths, dayAfter, trades } from "../src/engine/mock/calendar.js";
import { ruleById, defaults } from "../src/engine/day/strategies.js";
import { ACCOUNT } from "../src/engine/day/sim.js";
import { rng } from "../src/engine/invest/model.js";

const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
function market({ n = 60, T = 520, seed = 3 } = {}) {
  const u = rng(seed), dates = []; for (const d = new Date(Date.UTC(2020, 0, 2)); dates.length < T; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) dates.push(d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
  const codes = [], add = () => { const at = codes.length; codes.push(0); for (let i = 1; i < T; i++) codes.push(Math.round((u() - 0.495) * 400)); return at; };
  const market = [add(), 0, T, 500], stocks = Array.from({ length: n }, (_, i) => ({ id: `S${i}`, name: `S${i}`, sector: `K${i % 11}`, spans: [[0, 0]], at: add(), first: 0, n: T, px: 20 + 13 * i }));
  return { index: { eurusd: 1.1, dates, rf: dates.map(() => 0), market, stocks, spans: stocks.map(() => [[0, 0]]) }, codes };
}
const open = (m) => openMarket(m.index, Int16Array.from(m.codes));
/** The same market with its last days missing, as it looked back then. */
const cutTo = (m, mk, T) => openMarket({ ...m.index, dates: m.index.dates.slice(0, T), rf: m.index.rf.slice(0, T), market: [...m.index.market.slice(0, 2), T, mk.spyPx * Math.exp(mk.spy[T - 1] - mk.spy.at(-1))], stocks: m.index.stocks.map((s, i) => ({ ...s, n: T, px: level(mk.stocks[i], T - 1) })) }, Int16Array.from(m.codes));
const start = (mk, i, x = {}) => ({ money: 20000, slip: 5, from: mk.dates[i], cfg: { ...DEFAULTS, count: 10 }, fills: {}, days: {}, ...x });

test("published fees, worked by hand", () => {
  const ib = terms("ibkr", "usd"); near(brokerFee(ib, 100, 10000, false), 1, 1e-12); near(brokerFee(ib, 1000, 50000, false), 5, 1e-12); near(brokerFee(ib, 1, 40, false), 0.4, 1e-12, "1% limit");
  near(brokerFee(ib, 100, 10000, true), 1 + 0.206 + 0.0195, 1e-9, "sale"); near(brokerFee(terms("schwab", "usd"), 100, 10000, false), 0, 0);
  const de = terms("degiro", "other", OWN, 1.1); near(brokerFee(de, 5, 500, true), 2.2, 1e-12); near(de.fxEach, 0.0025, 0); near(terms("t212", "usd").fxEach, 0, 0); near(terms("t212", "other").fxEach, 0.0015, 0);
  near(convert(terms("ibkr", "other"), 10000), 2, 1e-12); near(convert(ib, 10000), 0, 0); near(brokerFee(terms("custom", "usd", { order: 2, pct: 0.1, fx: 0 }), 1, 1000, false), 3, 1e-12);
});
test("a budget buys as much as it can and never more", () => {
  for (const a of ACCOUNTS) for (const home of ["usd", "other"]) for (const [b, P] of [[1000, 37], [50, 480], [250, 249], [100000, 3.2]]) {
    const t = terms(a.id, home), n = affordable(t, b, P, 0.0005), cost = (k) => k * P * (1.0005 + t.fxEach) + brokerFee(t, k, k * P, false);
    assert.ok(cost(n) <= b + 0.011, `${a.id} ${b} ${P}: ${cost(n)}`); if (!t.frac) { assert.equal(n, Math.floor(n)); assert.ok(cost(n + 1) > b); } else assert.ok(cost(n) > b - 0.02);
  }
});
test("every dollar is accounted for, in every account", () => {
  const mk = open(market());
  for (const a of ACCOUNTS) for (const home of ["usd", "other"]) for (const stop of [0, 10]) {
    const t = terms(a.id, home, OWN, 1.1), r = runPicks(mk, start(mk, 300, { cfg: { ...DEFAULTS, count: 10, stop } }), t); let cash = 20000 - convert(t, 20000);
    for (const o of r.orders) cash += -o.side * o.value - o.fee;
    const yearly = t.yearly ? new Set(r.dates.slice(1).map((d) => Math.floor(d / 1e4))).size * t.yearly.most : 0;
    near(r.cash, cash - yearly, 1e-6, `${a.id} cash`); assert.ok(r.cash >= -1e-6); near(r.value.at(-1), r.cash + r.holdings.reduce((s, h) => s + h.value, 0), 1e-6);
    near(r.costs.broker + r.costs.fx + r.costs.slip, r.orders.reduce((s, o) => s + o.fee, 0) + yearly + convert(t, 20000), 1e-6, "costs"); assert.equal(r.value.length, r.bench.length); assert.equal(r.value.length, r.dates.length);
    // profit is price gains minus costs, nothing else
    near(r.value.at(-1) - 20000, r.orders.reduce((s, o) => s + (o.gain ?? 0), 0) + r.holdings.reduce((s, h) => s + h.gain, 0) - totals(r, 20000).costs, 1e-6, "profit");
  }
});
test("nothing trades before the start, and reviews come a month apart", () => {
  const mk = open(market()), r = runPicks(mk, start(mk, 300), terms("ibkr", "usd")), days = [...new Set(r.orders.map((o) => o.date))];
  assert.equal(days[0], mk.dates[300]); for (let k = 0; k < days.length; k++) assert.equal(days[k], mk.dates.find((d) => d >= addMonths(mk.dates[300], k))); assert.ok(r.next > mk.dates.at(-1)); assert.ok(days.length > 8);
  const w = runPicks(mk, start(mk, 300, { from: 20991231 }), terms("ibkr", "usd")); assert.equal(w.state, "waiting"); assert.equal(w.orders.length, 0);
});
test("prices that arrive later never change what was already traded", () => {
  const m = market(), mk = open(m), t = terms("ibkr", "usd"), full = runPicks(mk, start(mk, 300), t);
  for (const T of [301, 330, 400, 470]) { const r = runPicks(cutTo(m, mk, T), start(mk, 300), t); assert.deepEqual(r.orders.map((o) => [o.date, o.id, o.side]), full.orders.filter((o) => o.date <= mk.dates[T - 1]).map((o) => [o.date, o.id, o.side])); near(r.value.at(-1), full.value[T - 300], 0.02); }
});
test("locked decisions survive new settings and revised prices", () => {
  const m = market(), mk = open(m), t = terms("ibkr", "usd"), a = runPicks(mk, start(mk, 300), t), again = start(mk, 300, { fills: JSON.parse(JSON.stringify(a.fills)), cfg: { ...DEFAULTS, count: 10, weights: { calm: 3 } } });
  assert.deepEqual(runPicks(mk, again, t).orders, a.orders);
  const revised = open({ ...m, index: { ...m.index, stocks: m.index.stocks.map((s) => ({ ...s, px: s.px * 0.98 })) } }), b = runPicks(revised, again, t); b.orders.filter((o) => o.side > 0).forEach((o) => { const x = a.orders.find((q) => q.date === o.date && q.id === o.id); near(o.price, x.price, 1e-6); });
});
test("tonight's list is the one it really buys next", () => {
  const m = market(), mk = open(m), early = cutTo(m, mk, 400), cfg = { ...DEFAULTS, count: 10 }; assert.deepEqual(planned(early, start(mk, 400)).map((x) => x.id), runPicks(mk, start(mk, 400), terms("schwab", "usd")).orders.filter((o) => o.date === mk.dates[400]).map((o) => o.id));
  const u = upcoming(early), s = snapshot(mk, 400); assert.deepEqual(choose(u, cfg).map((x) => u.list[x.i].id), choose(s, cfg).map((x) => s.list[x.i].id));
});
test("stopping sells everything at the next close", () => {
  const mk = open(market()), r = runPicks(mk, start(mk, 300, { stopped: mk.dates[350] }), terms("ibkr", "other")); assert.equal(r.state, "stopped"); assert.equal(r.holdings.length, 0); assert.equal(r.dates.at(-1), mk.dates[350]); near(r.value.at(-1), r.cash, 1e-9);
});
test("no fees and no slippage: the fund comparison is the fund", () => {
  const mk = open(market()), r = runPicks(mk, start(mk, 300, { slip: 0 }), terms("custom", "usd", { order: 0, pct: 0, fx: 0, frac: true })); near(r.bench.at(-1) / 20000, Math.exp(mk.spy.at(-1) - mk.spy[300]), 1e-9); assert.equal(totals(r, 20000).costs, 0);
});
test("day trades: worked by hand, then locked", () => {
  const mk = open(market()), day = (i, o, c, move) => ({ date: mk.dates[i], size: 0, t: [0], n: 1, o: [o], h: [Math.max(o, c)], l: [Math.min(o, c)], c: [c], end: 1, atr: 0.02, prevMove: move, prevClose: o, above: true, wild: true });
  const S = [day(300, 100, 100, 0), day(301, 100, 102, -0.05), day(302, 100, 101, 0.05), day(303, 50, 50, 0)], rule = ruleById("after"), run = { ...start(mk, 301), slip: 0, sym: "SPY", acct: ACCOUNT, money: 10000 };
  const ib = runDay(mk, S, run, terms("ibkr", "usd"), rule, defaults(rule)); assert.equal(ib.orders.length, 2); const [a, b] = ib.orders;
  assert.equal(a.side, 1); near(a.gross, a.shares * 2, 1e-9); near(a.shares, 99.99, 0.001); near(a.fee, 2 + 20.6e-6 * a.shares * 102 + 0.000195 * a.shares, 1e-9); assert.equal(b.side, -1); assert.equal(b.shares, Math.floor(b.shares)); near(b.gross, -b.shares, 1e-9);
  near(ib.value.at(-1), 10000 + a.gain + b.gain, 1e-9); assert.deepEqual(ib.dates, mk.dates.slice(300, 304));
  assert.equal(runDay(mk, S, run, terms("t212", "usd"), rule, defaults(rule)).orders.length, 1, "no bets on falls");
  const later = runDay(mk, S.slice(3), { ...run, days: JSON.parse(JSON.stringify(ib.days)) }, terms("ibkr", "usd"), rule, { ...defaults(rule), mode: "follow" }); assert.deepEqual(later.orders, ib.orders); assert.equal(later.missing, 0);
  assert.equal(runDay(mk, S.slice(3), run, terms("ibkr", "usd"), rule, defaults(rule)).missing, 2);
  assert.equal(runDay(mk, S, { ...run, stopped: mk.dates[302] }, terms("ibkr", "usd"), rule, defaults(rule)).orders.length, 1);
});
test("the New York calendar", () => {
  assert.equal(nextSession(new Date("2026-12-27T12:00:00Z")), 20261228); assert.equal(nextSession(new Date("2026-12-28T14:29:00Z")), 20261228, "a minute before the open"); assert.equal(nextSession(new Date("2026-12-28T14:31:00Z")), 20261229); assert.equal(nextSession(new Date("2026-12-31T20:00:00Z")), 20270104);
  assert.equal(nextSession(new Date("2027-07-02T13:00:00Z")), 20270702, "summer time"); assert.equal(nextSession(new Date("2027-07-02T13:31:00Z")), 20270706); assert.equal(dayAfter(20270325), 20270329); assert.ok(!trades(20270101)); assert.equal(addMonths(20261231, 2), 20270228); assert.equal(addMonths(20261228, 1), 20270128);
});
test("a link carries an account whole and refuses nonsense", async () => {
  const { toLink, fromLink, cleanRun } = await import("../src/engine/mock/share.js"), mk = open(market()), r = runPicks(mk, start(mk, 300), terms("ibkr", "usd"));
  const run = cleanRun({ ...start(mk, 300, { fills: r.fills }), id: "abcd1", kind: "picks", acc: "ibkr", home: "usd" }), back = fromLink(toLink(run)); assert.deepEqual(back, run); assert.deepEqual(back.fills, r.fills);
  assert.deepEqual(runPicks(mk, back, terms("ibkr", "usd")).orders, r.orders);
  for (const bad of ["", "%%%", toLink({ id: "x" }), toLink({ ...run, acc: "nobody" }), toLink({ ...run, money: "1e9" }), toLink({ ...run, kind: "day", rule: "zzz" }), toLink({ ...run, id: "<img>" })]) assert.equal(fromLink(bad), null);
  assert.deepEqual(cleanRun({ ...run, fills: { 20210101: [["AAPL", "x", 1]], 20210104: [["AAPL", 1, 5, "ok"]], nope: [] } }).fills, { 20210104: [["AAPL", 1, 5, "ok"]] });
  const day = cleanRun({ ...run, kind: "day", rule: "orb", sym: "AAPL", p: { stop: 99999 }, acct: { risk: 5 }, days: { 20210104: [[1, 1, 100, 101, "a", "b", 570, 960]] } }); assert.deepEqual(day.p, defaults(ruleById("orb"))); assert.equal(day.acct.risk, ACCOUNT.risk); assert.equal(day.days[20210104].length, 1); assert.deepEqual(cleanRun(day), day);
});
