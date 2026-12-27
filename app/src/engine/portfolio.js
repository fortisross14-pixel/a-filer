import { beta, corr, std, DAYS, dot } from "./stats.js";
import { shrunkCov, matVec, variance, riskShares } from "./covariance.js";
import { bestAdditions } from "./optimize.js";

const YR = Math.sqrt(DAYS);

/** The most recent `days` in which every listed asset traded. */
export function windowOf(data, assets, days) {
  const T = data.dates.length;
  const first = Math.max(0, ...assets.map((a) => a.r.findIndex((x) => x != null)));
  const from = Math.max(first, T - days);
  return { from, days: T - from, cols: assets.map((a) => a.r.slice(from)), mkt: data.mkt.slice(from), rf: data.rf.slice(from) };
}

/** holdings: [{ asset, value }] in currency. */
export function analyse(data, holdings, days) {
  const total = holdings.reduce((s, h) => s + h.value, 0);
  const w = holdings.map((h) => h.value / total);
  const win = windowOf(data, holdings.map((h) => h.asset), days);
  const { S, shrink } = shrunkCov(win.cols);
  const betas = win.cols.map((c) => beta(c, win.mkt));
  const b = dot(w, betas), vol = Math.sqrt(variance(S, w)) * YR;
  const r = win.mkt.map((_, t) => win.cols.reduce((s, c, i) => s + w[i] * c[t], 0));
  const rho = corr(r, win.mkt), mktVol = std(win.mkt) * YR;
  const avgVol = S.reduce((s, row, i) => s + w[i] * Math.sqrt(row[i]), 0) * YR;
  const shares = riskShares(S, w), groups = new Map();
  holdings.forEach((h, i) => {
    const g = groups.get(h.asset.group) ?? { group: h.asset.group, money: 0, risk: 0 };
    g.money += w[i]; g.risk += shares[i];
    groups.set(h.asset.group, g);
  });
  const hedged = r.map((x, t) => x - b * win.mkt[t]);
  return {
    total, w, betas, beta: b, vol, mktVol, marketShare: rho * rho, shrink, days: win.days, from: win.from, r, mkt: win.mkt,
    hedgedVol: std(hedged) * YR, diversified: 1 - vol / avgVol, shares,
    groups: [...groups.values()].sort((x, y) => y.risk - x.risk),
  };
}

/** Which purchases with `budget` lower the total risk the most? */
export function offset(data, holdings, candidates, budget, days) {
  const all = [...holdings.map((h) => h.asset), ...candidates], n = holdings.length;
  const win = windowOf(data, all, days), { S } = shrunkCov(win.cols);
  const held = all.map((_, i) => (i < n ? holdings[i].value : 0));
  const cross = matVec(S, held).slice(n);
  const buys = bestAdditions(S.slice(n).map((r) => r.slice(n)), cross, budget);
  if (!buys) return null;
  const after = held.map((v, i) => (i < n ? v : buys[i - n]));
  const tot = after.reduce((a, b) => a + b, 0), betas = win.cols.map((c) => beta(c, win.mkt));
  return {
    buys: candidates.map((asset, i) => ({ asset, value: buys[i] })).filter((x) => x.value > budget * 0.01).sort((a, b) => b.value - a.value),
    beta: dot(after, betas) / tot, vol: (Math.sqrt(variance(S, after)) / tot) * YR,
  };
}

export const CRISES = [
  { name: "Financial crisis", from: 20071009, to: 20090309 },
  { name: "Euro crisis", from: 20110429, to: 20111003 },
  { name: "Late 2018", from: 20180920, to: 20181224 },
  { name: "Covid crash", from: 20200219, to: 20200323 },
  { name: "2022 rate rises", from: 20220103, to: 20221012 },
];
/** Total return of today's mix through past sell-offs, never rebalanced. Assets not yet listed are left out and counted. */
export function replay(data, holdings) {
  return CRISES.flatMap((c) => {
    const a = data.dates.findIndex((d) => d > c.from), b = data.dates.findLastIndex((d) => d <= c.to);
    if (a <= 0 || b <= a) return [];
    const run = (r) => r.slice(a, b + 1).reduce((v, x) => v * (1 + x), 1) - 1;
    const live = holdings.filter((h) => h.asset.r[a] != null), v = live.reduce((s, h) => s + h.value, 0);
    const total = holdings.reduce((s, h) => s + h.value, 0);
    if (v < total / 2) return [];
    return [{ ...c, mkt: run(data.mkt), port: live.reduce((s, h) => s + (h.value / v) * run(h.asset.r), 0), missing: holdings.length - live.length }];
  });
}
