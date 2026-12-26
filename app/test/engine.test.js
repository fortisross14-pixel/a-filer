import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import * as st from "../src/engine/stats.js";
import { shrunkCov, riskShares, variance } from "../src/engine/covariance.js";
import { minVariance, maxSharpe, riskParity, bestAdditions, betaRange } from "../src/engine/optimize.js";
import { backtest, judge, monthly, runAll, LOOKBACK } from "../src/engine/backtest.js";
import { STRATEGIES } from "../src/engine/strategies.js";
import { analyse, offset, replay } from "../src/engine/portfolio.js";
import { clusterOrder } from "../src/engine/market.js";
import { parseFrench, toReturns, unzipFirst } from "../scripts/parse.mjs";

const ref = JSON.parse(readFileSync(new URL("reference.json", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b}`);
const nearAll = (a, b, tol, msg) => { assert.equal(a.length, b.length); a.forEach((x, i) => near(x, b[i], tol, `${msg} [${i}]`)); };

test("beta, correlation, volatility and drawdown match gs-quant", () => {
  ref.R.forEach((r, i) => {
    near(st.beta(r, ref.m), ref.gs[i].beta, 1e-9, "beta");
    near(st.corr(r, ref.m), ref.gs[i].corr, 1e-9, "corr");
    near(st.annVol(r), ref.gs[i].vol, 1e-9, "vol");
    near(st.maxDrawdown(r), ref.gs[i].maxDD, 1e-9, "drawdown");
  });
});
test("regression with Newey-West errors matches statsmodels", () => {
  const f = st.ols(ref.R[2], [ref.m, ref.R[0]], 3);
  nearAll(f.coef, ref.ols.coef, 1e-10, "coef"); nearAll(f.se, ref.ols.se, 1e-10, "se"); near(f.r2, ref.ols.r2, 1e-10);
});
test("covariance shrinkage matches an independent implementation", () => {
  const { S, shrink } = shrunkCov(ref.R);
  near(shrink, ref.shrink, 1e-10); S.forEach((r, i) => nearAll([...r], ref.S[i], 1e-14, "S"));
});
test("optimisers match SciPy", () => {
  const S = ref.S, betas = ref.gs.map((g) => g.beta);
  nearAll(minVariance(S, { cap: 0.4 }), ref.minvar, 2e-4, "minvar");
  nearAll(minVariance(S, { cap: 0.5, betas, targetBeta: 0.9 }), ref.target, 2e-4, "target beta");
  nearAll(maxSharpe(S, ref.mu), ref.sharpe, 1e-3, "sharpe");
  const cross = S.map((r) => 100 * r[4] + 200 * r[5]);
  nearAll(bestAdditions(S, cross, 100).map((x) => x / 100), ref.add, 1e-3, "additions");
});
test("impossible beta targets are refused, not fudged", () => {
  const betas = ref.gs.map((g) => g.beta), [lo, hi] = betaRange(betas, 0.4);
  assert.equal(minVariance(ref.S, { cap: 0.4, betas, targetBeta: hi + 0.05 }), null);
  assert.equal(minVariance(ref.S, { cap: 0.4, betas, targetBeta: lo - 0.05 }), null);
});
test("risk parity gives equal risk shares", () => {
  riskShares(ref.S, riskParity(ref.S)).forEach((s) => near(s, 1 / 6, 1e-6));
});

// --- a made-up market where nothing has an edge: every return is beta x market + noise
function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 2 ** 32; }; }
function fakeMarket(T = 6000, n = 9, seed = 3) {
  const u = rng(seed), z = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const dates = [], d = new Date(Date.UTC(1990, 0, 1));
  while (dates.length < T) { if (d.getUTCDay() % 6) dates.push(d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()); d.setUTCDate(d.getUTCDate() + 1); }
  const rf = dates.map(() => 0.0001), mkt = dates.map(() => 0.0004 + 0.01 * z());
  const assets = Array.from({ length: n }, (_, i) => ({ id: `A${i}`, group: "g" + (i % 3), r: mkt.map((m) => 0.0001 + (0.5 + i / 8) * (m - 0.0001) + 0.006 * z()) }));
  return { dates, mkt, rf, assets };
}
const world = fakeMarket();

test("weights never depend on the day before the trade or anything later", () => {
  const cut = 2000, poisoned = { ...world, assets: world.assets.map((a, i) => ({ ...a, r: a.r.map((x, t) => (t >= cut ? (i % 2 ? 0.2 : -0.2) : x)) })) };
  for (const s of STRATEGIES) {
    const seen = [], spy = (list) => ({ weights: (c) => { const w = s.weights(c); list.push(w); return w; } });
    const a = [], b = [];
    const ra = backtest(world, spy(a)), rb = backtest(poisoned, spy(b));
    const start = LOOKBACK + 1;
    assert.deepEqual(ra.r.slice(0, cut - start), rb.r.slice(0, cut - start), s.id);
    // rebalances on days up to and including `cut` only used clean data
    const monthOf = (t) => Math.floor(world.dates[t] / 100);
    let k = 1; for (let t = start + 1; t <= cut; t++) if (monthOf(t) !== monthOf(t - 1)) k++;
    assert.deepEqual(a.slice(0, k), b.slice(0, k), s.id);
  }
});
test("where no edge exists, none is reported (averaged over 40 made-up markets)", () => {
  const runs = Array.from({ length: 40 }, (_, k) => runAll(fakeMarket(3300, 9, 1000 + 77 * k), { costBps: 0 }));
  STRATEGIES.forEach((s, i) => {
    const alphas = runs.map((r) => r[i].stats.alpha), ts = runs.map((r) => r[i].stats.t);
    // the long-short book pays about 0.8% a year in borrowing fees by design
    const off = st.mean(alphas) + (s.id === "neutral" ? 0.008 : 0), se = st.std(alphas) / Math.sqrt(40);
    assert.ok(Math.abs(off) < 3 * se, `${s.id}: average alpha ${off}, standard error ${se}`);
    assert.ok(st.std(ts) > 0.6 && st.std(ts) < 1.5, `${s.id}: t-values should spread like a bell curve, got ${st.std(ts)}`);
  });
});
test("the beta offset really does cancel the market", () => {
  const s = STRATEGIES.find((x) => x.id === "neutral");
  near(judge(backtest(world, s)).beta, 0, 0.12);
});
test("a planted edge is found", () => {
  const w2 = { ...world, assets: world.assets.map((a, i) => ({ ...a, r: a.r.map((x) => x + (i < 3 ? 0.0003 : 0)) })) };
  const st2 = judge(backtest(w2, STRATEGIES.find((x) => x.id === "lowbeta"), { costBps: 0 }));
  const base = judge(backtest(world, STRATEGIES.find((x) => x.id === "lowbeta"), { costBps: 0 }));
  near(st2.alpha - base.alpha, 0.0756, 0.006); assert.ok(st2.t > 3, `t=${st2.t}`);
});
test("accounting: costs, cash, borrowing and drift add up by hand", () => {
  const T = LOOKBACK + 3, dates = Array.from({ length: T }, (_, i) => 20200101 + (i % 28)); // one month throughout
  const flat = { dates, mkt: dates.map(() => 0), rf: dates.map(() => 0.001), assets: [0.01, 0.02, -0.01].map((x, i) => ({ id: `${i}`, r: dates.map(() => x) })) };
  const bt = backtest(flat, { weights: () => [1, 0.5, 0] }, { costBps: 10 });
  const fee = (0.5 * 0.005) / 252, r1 = 0.01 + 0.01 - 0.5 * 0.001 - fee;
  near(bt.r[0], (1 + r1) * (1 - 0.0015) - 1, 1e-12);
  const w = [1.01 / (1 + r1), 0.51 / (1 + r1)], cash = 1 - w[0] - w[1];
  near(bt.r[1], w[0] * 0.01 + w[1] * 0.02 + cash * 0.001 + (cash * 0.005) / 252, 1e-12);
});
test("near-zero and negative betas never cause runaway leverage", () => {
  const odd = { ...world, assets: world.assets.map((a, i) => ({ ...a, r: i < 3 ? a.r.map((x, t) => x - (0.5 + i / 8) * world.mkt[t] - (i ? 0.1 * world.mkt[t] : 0)) : a.r })) };
  const gross = [], s = STRATEGIES.find((x) => x.id === "neutral");
  backtest(odd, { weights: (c) => { const w = s.weights(c); gross.push(w.reduce((a, x) => a + Math.abs(x), 0)); return w; } });
  assert.ok(Math.max(...gross) <= 2 + 1e-9);
});
test("a wiped-out account stops at zero", () => {
  const T = LOOKBACK + 5, dates = Array.from({ length: T }, (_, i) => 20200101 + (i % 28)), z = dates.map(() => 0);
  const bt = backtest({ dates, mkt: z, rf: z, assets: [0, 1, 2].map((i) => ({ id: `${i}`, r: dates.map((_, t) => (t > LOOKBACK + 2 ? -0.6 : 0)) })) }, { weights: () => [2, 0, 0] });
  assert.equal(bt.r.at(-1), -1); assert.ok(bt.wiped); assert.equal(st.cagr(bt.r), -1);
});
test("monthly compounding", () => {
  const m = monthly([20200130, 20200131, 20200203], [[0.1, 0.1, 0.5]]);
  assert.deepEqual(m.keys, [202001, 202002]); near(m.series[0][0], 0.21, 1e-12);
});
test("portfolio: beta adds up, risk shares sum to one, offsets reduce risk", () => {
  const h = [{ asset: world.assets[8], value: 600 }, { asset: world.assets[7], value: 400 }], a = analyse(world, h, 1000);
  near(a.shares.reduce((x, y) => x + y, 0), 1, 1e-12);
  near(a.beta, 0.6 * a.betas[0] + 0.4 * a.betas[1], 1e-12);
  assert.ok(a.hedgedVol < a.vol);
  const o = offset(world, h, world.assets.slice(0, 4), 500, 1000);
  near(o.buys.reduce((s, b) => s + b.value, 0), 500, 6); assert.ok(o.vol < a.vol);
  assert.ok(Array.isArray(replay(world, h)));
});
test("clustering keeps lookalikes together", () => {
  const C = [[1, 0, 0.9, 0], [0, 1, 0, 0.9], [0.9, 0, 1, 0], [0, 0.9, 0, 1]], o = clusterOrder(C);
  assert.equal(Math.abs(o.indexOf(0) - o.indexOf(2)), 1);
});
test("data parsing: French tables, gaps, zips", () => {
  const t = parseFrench("notes\n\n,Mkt-RF,RF\n19630701,  -0.67,   0.012\n19630702,-99.99,0.012\n19630703, 0.5,0.012\n\n Equal\n,Mkt-RF,RF\n19630701,9,9\n");
  assert.deepEqual(t.cols, ["Mkt-RF", "RF"]); assert.deepEqual([...t.rows.keys()], [19630701, 19630703]); assert.equal(t.rows.get(19630701)[0], -0.67);
  assert.deepEqual(toReturns([1, 2, 3, 4, 5], new Map([[2, 100], [3, 110], [5, 121]])), [null, 10000, 0, 10000]);
  const body = Buffer.from("hello"), z = deflateRawSync(body), local = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20);
  e.writeUInt32LE(0x06054b50); e.writeUInt32LE(30 + z.length, 16);
  assert.equal(unzipFirst(Buffer.concat([local, z, c, e])).toString(), "hello");
});
