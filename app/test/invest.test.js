import test from "node:test";
import assert from "node:assert/strict";
import { cleanCloses, pack, GAP } from "../scripts/prices.mjs";
import { openMarket, snapshot, endOf, dayIndex, monthStarts, ranks, SIGNALS } from "../src/engine/invest/market.js";
import { DEFAULTS, choose, play, monthReturn, luck, history, tune, lead, rng, inCash } from "../src/engine/invest/model.js";

const near = (a, b, tol = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} vs ${b}`);
const num = (d) => d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
function days(n) { const o = [], d = new Date(Date.UTC(2020, 0, 1)); while (o.length < n) { if (d.getUTCDay() % 6) o.push(num(d)); d.setUTCDate(d.getUTCDate() + 1); } return o; }
/** A made-up market. edge(i) adds a daily drift to stock i; spans(i) sets membership. */
function make({ n = 60, T = 700, seed = 1, edge = () => 0, spans = () => [[0, 0]], tweak = (p) => p, ml = null } = {}) {
  const u = rng(seed), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), dates = days(T), codes = [], stocks = [];
  const add = (f, i) => { let v = 0; const m = new Map(dates.map((d, t) => [d, (v += t ? f(t) : 0)])); const p = pack(dates, tweak(m, i, dates), 0, T - 1), at = codes.length; codes.push(...p.codes); return [at, p.first, p.codes.length]; };
  const market = add(() => 0.0003 + 0.008 * z(), -1);
  for (let i = 0; i < n; i++) { const [at, first, len] = add(() => edge(i) + 0.02 * z(), i); stocks.push({ id: `S${String(i).padStart(3, "0")}`, name: `Stock ${i}`, sector: `Sector ${i % 6}`, spans: spans(i), at, first, n: len }); }
  return openMarket({ dates, rf: dates.map(() => 1000), market, stocks, spans: stocks.map((s) => s.spans) }, Int16Array.from(codes), ml);
}
const cfg = { ...DEFAULTS, sector: 0 };

test("prices survive packing, short gaps are carried and long ones left empty", () => {
  const d = days(40), m = new Map(d.map((x, i) => [x, Math.log(100 + i * 3.7)])); [5, 6].forEach((i) => m.delete(d[i])); for (let i = 20; i < 30; i++) m.delete(d[i]);
  const p = pack(d, m, 0, 39), mk = openMarket({ dates: d, rf: d.map(() => 0), market: [0, 0, 40], stocks: [], spans: [] }, Int16Array.from(p.codes));
  near(mk.spy[39] - mk.spy[0], Math.log(100 + 39 * 3.7) - Math.log(100), 1e-4); assert.equal(mk.spy[6], mk.spy[4]); assert.equal(p.codes[27], GAP); assert.ok(Number.isNaN(mk.spy[27]));
});
test("a spin-off counted twice is undone, a dividend is kept", () => {
  const s = (d) => Date.UTC(2020, 0, d) / 1000, r = { timestamp: [2, 3, 6, 7].map(s), meta: { gmtoffset: 0 }, indicators: { quote: [{ close: [100, 104, 99, 99] }], adjclose: [{ adjclose: [60, 100, 98, 98] }] } };
  const p = [...cleanCloses(r, 20200131, num).values()]; near(p[1], Math.log(1.04)); near(p[2] - p[1], Math.log(0.98));
  assert.equal(cleanCloses(r, 20200106, num).size, 3);
});
test("a month runs from month end to month end, or to the same day next month", () => {
  const d = days(200), t = dayIndex(d, 20200131); assert.equal(d[endOf(d, t)], 20200228); assert.equal(d[endOf(d, dayIndex(d, 20200212))], 20200312);
  assert.equal(d[endOf(d, dayIndex(d, 20200430))], 20200529); assert.equal(endOf(d, 199), 199);
});
test("nothing after the evening before can change the picks", () => {
  const T = 700, t = 500, a = make({ T }), b = make({ T, tweak: (m, i, dates) => new Map([...m].map(([d, v], k) => [d, k >= t ? v + Math.sin(k * (i + 2)) * 0.3 : v])) });
  for (const w of SIGNALS.map((s) => ({ [s.id]: 1 })).concat(DEFAULTS.weights)) for (const size of ["equal", "calm"]) {
    const c = { ...cfg, weights: w, size, brake: "on" }, A = snapshot(a, t), B = snapshot(b, t);
    assert.deepEqual(choose(A, c), choose(B, c)); assert.equal(inCash(A, c), inCash(B, c));
  }
  assert.notEqual(monthReturn(a, snapshot(a, t), cfg), monthReturn(b, snapshot(b, t), cfg));
});
test("only companies in the index that evening can be bought", () => {
  const d = days(700), mk = make({ spans: (i) => (i < 20 ? [[0, 0]] : i < 40 ? [[0, d[450]]] : [[d[600], 0]]) });
  assert.equal(snapshot(mk, 400).list.length, 40); assert.equal(snapshot(mk, 500).list.length, 20); assert.equal(snapshot(mk, 650).list.length, 40); assert.equal(snapshot(mk, 500).members, 20);
});
test("the money adds up, day by day and in the shortcut", () => {
  const mk = make(), s = snapshot(mk, 480);
  for (const c of [cfg, { ...cfg, size: "calm" }, { ...cfg, stop: 5 }, { ...cfg, cost: 0, count: 7 }]) {
    const r = play(mk, s, c); near(r.value.at(-1) / c.money - 1, monthReturn(mk, s, c), 1e-12); assert.equal(r.value.length, s.end - s.t + 1);
    near(r.picks.reduce((x, p) => x + p.put, 0), c.money, 1e-6); near(r.picks.reduce((x, p) => x + p.gain, 0), r.value.at(-1) - c.money, 1e-6);
  }
  const all = { ...cfg, count: 60, cost: 0 }; near(monthReturn(mk, s, all), s.avg, 1e-12, "owning everything is the average");
});
test("a stop sells the day after it is hit and then sits still", () => {
  const mk = make({ seed: 3 }), s = snapshot(mk, 480), r = play(mk, s, { ...cfg, stop: 4, count: 60 }), hit = r.picks.filter((p) => p.sold);
  assert.ok(hit.length > 5); for (const p of hit) { const k = p.sold - s.t; assert.ok(p.path[k - 1] / p.put < 0.961); assert.equal(p.path[k], p.path.at(-1)); }
});
test("sector limit, and the brake moves to cash", () => {
  const mk = make(), s = snapshot(mk, 480), n = {}; for (const x of choose(s, { ...DEFAULTS, sector: 3, count: 18 })) n[s.list[x.i].sector] = (n[s.list[x.i].sector] ?? 0) + 1;
  assert.ok(Object.values(n).every((v) => v <= 3)); const down = { ...s, up: false }; near(monthReturn(mk, down, { ...cfg, brake: "on" }), s.cash, 1e-12); assert.ok(s.cash > 0.001);
});
test("finds an edge that is there, and none where there is none", () => {
  const good = make({ n: 100, T: 1300, edge: (i) => (i < 20 ? 0.0025 : 0) }), none = make({ n: 100, T: 1300, seed: 5 }), w = { ...cfg, weights: { year: 1 }, cost: 0 };
  const g = lead(history(good, monthStarts(good.dates, 202001), w), "avg"), z = lead(history(none, monthStarts(none.dates, 202001), w), "avg");
  assert.ok(g.t > 6, `planted ${g.t}`); assert.ok(Math.abs(z.t) < 2.6, `none ${z.t}`);
});
test("random baskets: a perfect pick beats nearly all, ranks are fair", () => {
  const mk = make(), s = snapshot(mk, 480), best = { ...s, rank: s.rank.map(() => ranks(s.got)) }; assert.ok(luck(best, cfg) > 0.999); ranks([3, 1, 1, 9]).forEach((x, i) => near(x, [1 / 6, -1 / 3, -1 / 3, 0.5][i], 1e-12));
  // picking is a plain sort by score, whatever shortcuts it takes
  const w = ranks(s.got), order = [...w].map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 20).map((x) => x[1]); assert.deepEqual(choose(best, { ...cfg, weights: { year: 1 } }).map((x) => x.i), order);
});
test("tuning looks at the chosen months only and reports earlier ones apart", () => {
  const mk = make({ T: 900 }), st = monthStarts(mk.dates, 202001), ch = st.slice(-3).map((s) => s.month), r = tune(mk, st, ch, cfg, 40);
  assert.equal(r.rows.length, 40); assert.equal(r.months, 3); assert.equal(r.earlier, st.length - 3); assert.equal(r.best.on, Math.max(...r.rows.map((x) => x.on)));
  const me = history(mk, st.filter((s) => ch.includes(s.month)), { ...cfg, weights: r.best.weights, count: r.best.count }); near(r.best.on, lead(me).mean, 1e-12);
});
test("machine-learning picks follow their ranked list and skip months without one", () => {
  const ids = Array.from({ length: 60 }, (_, i) => `S${String(i).padStart(3, "0")}`), l = [7, 3, 59, 12, 40], ml = { ids, ml: { 202112: l }, net: {} }, mk = make({ ml }), st = monthStarts(mk.dates, 202101), c = { ...cfg, brain: "ml", count: 3 };
  const h = history(mk, st, c); assert.deepEqual(h.map((r) => r.month), [202112]); const s = snapshot(mk, h[0].t); assert.deepEqual(choose(s, c).map((x) => s.list[x.i].id), ["S007", "S003", "S059"]);
  assert.equal(history(mk, st, { ...c, brain: "net" }).length, 0);
});
