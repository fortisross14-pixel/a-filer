import { annVol, cagr, maxDrawdown, sharpe, ols, std } from "./stats.js";
import { shrunkCov, variance } from "./covariance.js";
import { STRATEGIES } from "./strategies.js";

export const LOOKBACK = 756; // three years of trading days
const FEE = 0.005 / 252;     // 0.5% a year on borrowed cash and on shorted value

const month = (d) => Math.floor(d / 100); // 20240131 -> 202401

/**
 * Walk forward through history: on the first trading day of each month, choose weights
 * from data ending the day BEFORE the trade, then live with them until the next month.
 *
 * data: { dates, mkt, rf, assets: [{ id, r }] }, where r[t] is null before an asset exists.
 */
export function backtest(data, strategy, { costBps = 10, matchRisk = false } = {}) {
  const { dates, mkt, rf, assets } = data, n = assets.length, T = dates.length;
  let w = new Array(n).fill(0), started = false, turnover = 0, kept = 0, rebalances = 0;
  const out = { dates: [], r: [], mkt: [], rf: [], weights: null };

  for (let t = LOOKBACK + 1; t < T; t++) {
    let cost = 0;
    if (month(dates[t]) !== month(dates[t - 1]) || !started) {
      const from = t - 1 - LOOKBACK, to = t - 1; // excludes t-1: a day passes before trading
      const live = assets.map((_, i) => i).filter((i) => assets[i].r[from] != null);
      if (live.length < 3) continue;
      const cols = live.map((i) => assets[i].r.slice(from, to));
      const m = mkt.slice(from, to);
      let v = strategy.weights({ cols, mkt: m, rf: rf.slice(from, to) });
      if (!v) { v = live.map((i) => w[i]); kept++; }
      if (matchRisk) {
        const sd = Math.sqrt(variance(shrunkCov(cols.map((c) => c.slice(-126))).S, v));
        const k = sd > 0 ? Math.min(2, std(m.slice(-126)) / sd) : 1;
        v = v.map((x) => x * k);
      }
      const next = new Array(n).fill(0);
      live.forEach((i, k) => (next[i] = v[k]));
      const traded = next.reduce((s, x, i) => s + Math.abs(x - w[i]), 0);
      cost = (traded * costBps) / 1e4;
      if (started) turnover += traded;
      rebalances++;
      w = next;
      started = true;
      out.weights = next.slice();
    }
    let r = 0, net = 0, short = 0;
    for (let i = 0; i < n; i++) if (w[i]) {
      r += w[i] * assets[i].r[t];
      net += w[i];
      if (w[i] < 0) short -= w[i];
    }
    const cash = 1 - net;
    r += cash * rf[t] - (Math.max(0, -cash) + short) * FEE;
    if (r <= -1) { // wiped out: borrowed or shorted into a total loss, nothing left to trade
      out.dates.push(dates[t]); out.r.push(-1); out.mkt.push(mkt[t]); out.rf.push(rf[t]);
      out.wiped = dates[t];
      break;
    }
    for (let i = 0; i < n; i++) if (w[i]) w[i] = (w[i] * (1 + assets[i].r[t])) / (1 + r);
    r = (1 + r) * (1 - cost) - 1;
    out.dates.push(dates[t]); out.r.push(r); out.mkt.push(mkt[t]); out.rf.push(rf[t]);
  }
  out.turnover = out.r.length ? (turnover / out.r.length) * 252 : 0;
  out.kept = kept;
  out.rebalances = rebalances;
  return out;
}

/** Compound daily series into calendar months. */
export function monthly(dates, series) {
  const keys = [], out = series.map(() => []);
  let cur = null, acc;
  const flush = () => { if (cur != null) { keys.push(cur); acc.forEach((a, k) => out[k].push(a - 1)); } };
  dates.forEach((d, t) => {
    if (month(d) !== cur) { flush(); cur = month(d); acc = series.map(() => 1); }
    series.forEach((s, k) => (acc[k] *= 1 + s[t]));
  });
  flush();
  return { keys, series: out };
}

export function describe(r, mkt, rf) {
  return { cagr: cagr(r), vol: annVol(r), sharpe: sharpe(r, rf), maxDD: maxDrawdown(r) };
}

/**
 * Judge a backtest against the market.
 * alpha  = yearly return left after paying for its market beta
 * factor = the same after also paying for size, value, profitability, investment and
 *          momentum, when those series exist: is this skill, or a known tilt?
 */
export function judge(bt, factors = null) {
  const s = describe(bt.r, bt.mkt, bt.rf);
  const m = monthly(bt.dates, [bt.r, bt.mkt, bt.rf]);
  const [r, k, f] = m.series, ex = r.map((x, i) => x - f[i]), mx = k.map((x, i) => x - f[i]);
  const capm = ols(ex, [mx]);
  s.beta = capm.coef[1];
  s.alpha = capm.coef[0] * 12;
  s.t = capm.t[0];
  if (factors) {
    const at = new Map(factors.dates.map((d, i) => [d, i])), ix = bt.dates.map((d) => at.get(d));
    const fm = monthly(bt.dates, factors.series.map((c) => ix.map((i) => c[i])));
    const multi = ols(ex, [mx, ...fm.series]);
    s.factorAlpha = multi.coef[0] * 12;
    s.factorT = multi.t[0];
    s.loadings = multi.coef.slice(2);
  }
  // How often did a ten-year holder end up ahead of the market?
  const W = 120;
  if (r.length > W) {
    let won = 0, all = 0, d = 0;
    const rel = r.map((x, i) => Math.log1p(x) - Math.log1p(k[i]));
    rel.forEach((x, i) => { d += x; if (i >= W) d -= rel[i - W]; if (i >= W - 1) { all++; if (d > 0) won++; } });
    s.won10 = won / all;
  }
  s.turnover = bt.turnover;
  return s;
}

/** Yearly return, strategy minus market, for each calendar decade with 2+ years of data. */
export function byDecade(bt) {
  const g = new Map();
  bt.dates.forEach((d, t) => {
    const k = Math.floor(d / 1e5) * 10;
    if (!g.has(k)) g.set(k, [[], [], []]);
    g.get(k)[0].push(bt.r[t]); g.get(k)[1].push(bt.mkt[t]); g.get(k)[2].push(bt.rf[t]);
  });
  return [...g].filter(([, [a]]) => a.length > 500).map(([decade, [a, b, f]]) => ({
    decade, strat: cagr(a), mkt: cagr(b), diff: cagr(a) - cagr(b), sharpe: sharpe(a, f), mktSharpe: sharpe(b, f),
  }));
}

export function runAll(data, opts) {
  return STRATEGIES.map((s) => { const bt = backtest(data, s, opts); return { ...s, bt, stats: judge(bt, data.factors) }; });
}
