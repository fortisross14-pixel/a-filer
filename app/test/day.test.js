import test from "node:test";
import assert from "node:assert/strict";
import { buildSessions, toDaily } from "../src/engine/day/sessions.js";
import { RULES, ruleById, defaults } from "../src/engine/day/strategies.js";
import { ACCOUNT, tradeDay, run, summary, tValue } from "../src/engine/day/sim.js";
import { sweep, splitTest, walkForward, luckyBest, normal, inverseNormal } from "../src/engine/day/tune.js";
import { toBars, trimSpikes, fromBinance, joinBars } from "../scripts/parse.mjs";

const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
function rng(seed) { let s = seed; return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }

/**
 * A random walk of tiny equal ticks, 30 a minute. drift() can plant an edge.
 * Fine ticks matter: if price could jump over a level, filling a stop order AT the level would be a free gift.
 */
function walk({ days = 300, size = 5, seed = 1, drift = () => 0, noise = 0.0005 } = {}) {
  const tick = noise / Math.sqrt(30), up = Math.exp(tick), down = 1 / up;
  const u = rng(seed), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const bars = { d: [], m: [], o: [], h: [], l: [], c: [], v: [] }, daily = { d: [], o: [], h: [], l: [], c: [] };
  let p = 100; const day = new Date(Date.UTC(2018, 0, 1));
  for (let k = 0; k < days; day.setUTCDate(day.getUTCDate() + 1)) {
    if (!(day.getUTCDay() % 6)) continue;
    k++;
    const d = day.getUTCFullYear() * 1e4 + (day.getUTCMonth() + 1) * 100 + day.getUTCDate();
    p *= Math.exp(tick * Math.round((0.004 * z()) / tick)); // overnight move, a whole number of ticks
    const O = p; let H = p, L = p, st = {};
    for (let m = 570; m < 960; m += size) {
      const o = p; let h = p, l = p;
      const chance = 0.5 + drift(m, st, p / O - 1) / 60 / tick;
      for (let q = 0; q < size * 30; q++) { p *= u() < chance ? up : down; if (p > h) h = p; if (p < l) l = p; }
      bars.d.push(d); bars.m.push(m); bars.o.push(o); bars.h.push(h); bars.l.push(l); bars.c.push(p); bars.v.push(1000);
      H = Math.max(H, h); L = Math.min(L, l);
    }
    daily.d.push(d); daily.o.push(O); daily.h.push(H); daily.l.push(L); daily.c.push(p);
  }
  return { bars, daily, size };
}
const make = (w) => ({ five: buildSessions(w.bars, w.size, w.daily), daily: buildSessions(w.daily, 0, w.daily) });
const free = { ...ACCOUNT, cost: 0, risk: 1 };

test("no rule can see the future: changing later bars never changes earlier fills", () => {
  const w = walk({ days: 80, size: 15 }), base = make(w).five;
  for (const rule of RULES) for (const cut of [1, 3, 8, 20]) {
    // from bar `cut` of every day on, prices are garbage; same-day highs, lows and closes change too
    const k = 60, bent = structuredClone(base[k]);
    for (let i = cut; i < bent.n; i++) for (const f of ["o", "h", "l", "c", "vwap", "spread"]) bent[f][i] *= i % 2 ? 1.07 : 0.93;
    for (let i = cut; i < bent.n; i++) { bent.h[i] = Math.max(bent.h[i], bent.o[i], bent.c[i]); bent.l[i] = Math.min(bent.l[i], bent.o[i], bent.c[i]); }
    bent.high = 999; bent.low = 1; bent.close = 500;
    const go = (d) => tradeDay(d, base.slice(k - 40, k), rule, defaults(rule), free, true);
    const a = go(base[k]), b = go(bent);
    assert.deepEqual(a.path.slice(0, cut), b.path.slice(0, cut), `${rule.id} path before bar ${cut}`);
    assert.deepEqual(a.trades.filter((t) => t.j < cut), b.trades.filter((t) => t.j < cut), `${rule.id} trades before bar ${cut}`);
    const ins = (r) => r.trades.filter((t) => t.i < cut).map((t) => [t.i, t.side, t.entry]);
    assert.deepEqual(ins(a), ins(b), `${rule.id} entries before bar ${cut}`);
  }
});
test("what is known before the open excludes the day itself", () => {
  const w = walk({ days: 60 }), a = make(w).five, d2 = structuredClone(w.daily), i = 40;
  d2.h[i] *= 2; d2.l[i] /= 2; d2.c[i] *= 1.5;
  const b = buildSessions(w.bars, w.size, d2), at = (s) => s.find((x) => x.date === w.daily.d[i]);
  assert.equal(at(a).atr, at(b).atr); assert.equal(at(a).prevMove, at(b).prevMove);
});
test("random prices give no edge, and costs show up in full", () => {
  const S = Array.from({ length: 24 }, (_, i) => make(walk({ days: 250, seed: 50 + i })));
  for (const rule of RULES) {
    const p = defaults(rule), all = S.map((s) => run(s.five, rule, p, free));
    const edges = all.map((r) => summary(r.rets, r.trades).edge), m = edges.reduce((a, b) => a + b) / edges.length;
    const se = Math.sqrt(edges.reduce((a, b) => a + (b - m) ** 2, 0) / 23 / 24);
    // Assuming the worse order inside a bar may cost a little. It must never help.
    assert.ok(m < 3 * se + 0.5 && m > -3 * se - 2, `${rule.id}: ${m.toFixed(2)} bp per trade, standard error ${se.toFixed(2)}`);
    const paid = run(S[0].five, rule, p, { ...free, cost: 5 });
    if (paid.trades.length) near((paid.trades[0].gross - paid.trades[0].ret) / paid.trades[0].size, 0.001, 0.0001, `${rule.id} cost`);
  }
});
test("a planted trend is found by the breakout rule and hurts the fade rule", () => {
  const trend = make(walk({ days: 250, drift: (m, st, x) => { if (m === 600 && st.s == null) st.s = Math.sign(x); return m >= 600 ? (st.s ?? 0) * 0.00004 : 0; } })).five;
  const e = (id) => { const r = run(trend, ruleById(id), defaults(ruleById(id)), free); return tValue(r.rets); };
  assert.ok(e("orb") > 3, `orb ${e("orb")}`); assert.ok(e("late") > 1.5, `late ${e("late")}`); assert.ok(e("fade") < -2, `fade ${e("fade")}`);
});

// --- hand-checked single days
const day = (rows, x = {}) => { const [o, h, l, c] = [0, 1, 2, 3].map((k) => rows.map((r) => r[k])); return { n: rows.length, size: 60, t: rows.map((_, i) => 570 + 60 * i), open: 570, end: 570 + 60 * rows.length, o, h, l, c, vwap: c, spread: c.map(() => 1), prevClose: 100, above: true, wild: true, prevHigh: 102, prevLow: 98, atr: 0.02, ...x }; };
const script = (orders) => ({ plan: () => (i) => orders[i] ?? [] });
const acct = { money: 1, risk: 0.01, lev: 2, cost: 10, side: "both" };

test("market order, sizing by stop, costs and close by hand", () => {
  const r = tradeDay(day([[100, 101, 99.5, 100.5], [101, 104, 100.8, 103]]), [], script({ 0: [{ enter: 1, stop: 100, why: "" }] }), {}, acct, true);
  const gap = 1 / 101, size = Math.min(2, 0.01 / gap), ret = size * ((103 * 0.999) / (101 * 1.001) - 1);
  near(r.ret, ret, 1e-12); assert.equal(r.trades[0].whyOut, "End of the day"); near(r.path.at(-1), 1 + ret, 1e-12);
});
test("stops: normal fill, gap through the stop, and worst case when both are touched", () => {
  const go = (rows, o) => tradeDay(day(rows), [], script({ [-1]: [o] }), {}, { ...acct, cost: 0, risk: 1, lev: 1 }).ret;
  near(go([[100, 101, 98, 100]], { enter: 1, stop: 99, target: 105 }), -0.01, 1e-12, "stop");
  near(go([[100, 101, 99.5, 100], [95, 96, 94, 96]], { enter: 1, stop: 99 }), -0.05, 1e-12, "gap");
  near(go([[100, 106, 98, 104]], { enter: 1, stop: 99, target: 105 }), -0.01, 1e-12, "both");
  near(go([[100, 106, 99.5, 104]], { enter: 1, stop: 99, target: 105 }), 0.05, 1e-12, "target");
  near(go([[100, 101, 95, 96]], { enter: -1, stop: 102, target: 96 }), 0.04, 1e-12, "short target");
});
test("resting orders fill at the level or worse, and only one side fills", () => {
  const both = [{ enter: 1, at: 102 }, { enter: -1, at: 98 }], go = (rows, side = "both") => tradeDay(day(rows), [], script({ [-1]: both }), {}, { ...acct, cost: 0, lev: 1, side }).trades;
  near(go([[100, 103, 99, 103]])[0].entry, 102, 0); near(go([[100, 101, 99, 100], [104, 105, 103, 105]])[0].entry, 104, 0, "opens beyond");
  const worst = go([[100, 103, 97, 97.5]]); assert.equal(worst.length, 1); assert.equal(worst[0].side, 1); // long at 102 loses more
  assert.equal(go([[100, 101, 97, 97]], "long").length, 0);
});
test("an open that jumps past the stop means no trade", () => {
  assert.equal(tradeDay(day([[100, 101, 99, 100], [98, 99, 97, 98]]), [], script({ 0: [{ enter: 1, stop: 99 }] }), {}, acct).trades.length, 0);
});
test("every position is closed by the end of the day and trades add up to the day's result", () => {
  const s = make(walk({ days: 120, size: 30 }));
  for (const rule of RULES) for (const set of rule.intraday ? [s.five] : [s.five, s.daily]) for (let k = 30; k < set.length; k++) {
    const r = tradeDay(set[k], set.slice(0, k), rule, defaults(rule), ACCOUNT, true);
    near(r.trades.reduce((v, t) => v * (1 + t.ret), 1) - 1, r.ret, 1e-12); near(r.path.at(-1) - 1, r.ret, 1e-12);
  }
});
test("tuning: winner of the first part, walk-forward uses only the past", () => {
  const cells = [{ x: 1, y: 1, rets: [0.1, 0.1, 0.1, -0.1, -0.1, -0.1] }, { x: 2, y: 1, rets: [0, 0, 0, 0.1, 0.1, 0.1] }];
  const s = splitTest(cells, 3); assert.equal(s.best.x, 1); assert.equal(s.better, 1); near(s.best.after, 0.9 ** 3 - 1, 1e-12);
  const wf = walkForward(cells, 5); assert.equal(wf.first, 1); assert.equal(wf.rets.length, 5); assert.deepEqual(wf.rets.slice(0, 2), [0.1, 0.1]); assert.equal(wf.picks[0].x, 1);
  const g = sweep(make(walk({ days: 60 })).five, ruleById("orb"), defaults(ruleById("orb")), ACCOUNT); assert.equal(g.cells.length, 48);
});
test("luck maths", () => {
  near(normal(1.96), 0.975, 1e-4); near(inverseNormal(0.975), 1.96, 1e-3);
  // compare with the real average best of 50 random t-values
  const u = rng(9), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); let s = 0;
  for (let i = 0; i < 4000; i++) s += Math.max(...Array.from({ length: 50 }, z));
  near(luckyBest(50), s / 4000, 0.05);
});
test("Yahoo bars: time zones, after-hours, closing stamp, unfinished day, dividends", () => {
  const at = (s) => Date.parse(s) / 1000, mk = (ts, vol) => ({ timestamp: ts.map(at), meta: { exchangeTimezoneName: "America/New_York" }, indicators: { quote: [{ open: ts.map(() => 10), high: ts.map(() => 11), low: ts.map(() => 9), close: ts.map(() => 10), volume: vol }] } });
  const r = toBars(mk(["2026-07-01T13:30:00Z", "2026-07-01T20:00:00Z", "2026-12-24T14:30:00Z", "2026-12-24T18:00:00Z", "2026-12-28T14:30:00Z"], [5, 0, 5, 0, 5]), 5, false, at("2026-12-28T16:00:00Z"));
  assert.deepEqual(r.d, [20260701, 20261224]); assert.deepEqual(r.m, [570, 570]);
  const x = mk(["2026-07-01T13:30:00Z"], [5]); x.indicators.adjclose = [{ adjclose: [5] }];
  const d = toBars(x, 0, false); assert.deepEqual([d.o[0], d.h[0], d.l[0], d.c[0]], [5, 5.5, 4.5, 5]);
});
test("filters only let through the days and directions they should", () => {
  const w = make(walk({ days: 400, size: 30 })).five, r = ruleById("vol"), p = defaults(r);
  const sides = (a) => w.flatMap((d, k) => tradeDay(d, w.slice(0, k), r, p, { ...ACCOUNT, ...a }).trades.map((t) => [d, t.side]));
  const t = sides({ trend: "with" }); assert.ok(t.length > 20 && t.every(([d, s]) => (s > 0) === d.above));
  const m = sides({ mood: "wild" }); assert.ok(m.length > 20 && m.every(([d]) => d.wild));
});
test("hourly bars: the last half-hour bar still counts as before the close", () => {
  const w = make(walk({ days: 40, size: 30 })).five; assert.equal(w[0].end, 960);
  const b = { d: [], m: [], o: [], h: [], l: [], c: [], v: [] }, dl = { d: [], o: [], h: [], l: [], c: [] };
  for (let k = 0; k < 30; k++) { const d = 20200101 + k; for (let m = 570; m < 960; m += 60) { b.d.push(d); b.m.push(m); const p = 100 + k + m / 1000; b.o.push(p); b.h.push(p + 1); b.l.push(p - 1); b.c.push(p + 0.1); b.v.push(1); } dl.d.push(d); dl.o.push(100 + k); dl.h.push(102 + k); dl.l.push(99 + k); dl.c.push(101 + k); }
  const s = buildSessions(b, 60, dl), x = tradeDay(s[5], s.slice(0, 5), ruleById("late"), defaults(ruleById("late")), ACCOUNT);
  assert.equal(s[5].end, 960); assert.equal(x.trades.length, 1); assert.equal(x.trades[0].i, 6);
});
test("Binance bars: both time units, bad rows, joining and daily totals", () => {
  const h = 3600e3, a = Date.UTC(2024, 11, 31), b = Date.UTC(2025, 0, 1);
  const rows = (t, k, n) => Array.from({ length: n }, (_, i) => `${(t + i * h) * k},${10 + i},${12 + i},${9 + i},${11 + i},5`).join("\n");
  const x = fromBinance(rows(a, 1, 24) + "\nopen_time,open,high,low,close\n1,0,0,0,0\n"), y = fromBinance(rows(b, 1000, 24));
  assert.equal(x.d.length, 24); assert.deepEqual([x.d[0], x.m[1], y.d[0], y.m[23]], [20241231, 60, 20250101, 1380]);
  const tail = { ...fromBinance(rows(b, 1, 24) + "\n" + rows(b + 24 * h, 1, 24) + "\n" + rows(b + 48 * h, 1, 5)) };
  const j = joinBars([x, y], tail); assert.deepEqual([...new Set(j.d)], [20241231, 20250101, 20250102]); assert.equal(j.d.length, 72);
  const d = toDaily(j); assert.deepEqual([d.d.length, d.o[0], d.h[0], d.l[0], d.c[0]], [3, 10, 35, 9, 34]);
});
test("a lone misreported spike is trimmed, a real move is kept", () => {
  const n = 20, b = { d: Array(n).fill(1), m: [...Array(n).keys()], o: Array(n).fill(100), h: Array(n).fill(100.5), l: Array(n).fill(99.5), c: Array(n).fill(100), v: Array(n).fill(1) };
  b.h[5] = 115; b.l[9] = 80; // vanish within the bar
  b.h[14] = 112; b.c[14] = 111; b.o[15] = 111; b.h[15] = 112; // price really moved
  const t = trimSpikes(b); assert.deepEqual([t.h[5], t.l[9], t.h[14], t.h[15]], [100.5, 99.5, 112, 112]); assert.equal(b.h[5], 115);
});
