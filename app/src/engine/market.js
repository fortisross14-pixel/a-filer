import { corr, beta, annVol, cagr, maxDrawdown, sharpe, ols } from "./stats.js";

export function summarise(data, assets, days) {
  const T = data.dates.length;
  return assets.map((a) => {
    const from = Math.max(T - days, a.r.findIndex((x) => x != null));
    const r = a.r.slice(from), m = data.mkt.slice(from), rf = data.rf.slice(from);
    const fit = ols(r.map((x, i) => x - rf[i]), [m.map((x, i) => x - rf[i])], 5);
    return {
      asset: a, days: r.length, full: r.length >= Math.min(days, T), beta: beta(r, m), corr: corr(r, m),
      vol: annVol(r), cagr: cagr(r), maxDD: maxDrawdown(r), sharpe: sharpe(r, rf), alpha: a.kind === "market" ? null : fit.coef[0] * 252, t: a.kind === "market" ? null : fit.t[0],
    };
  });
}

/** Order assets so that ones moving together sit side by side (average-linkage clustering). */
export function clusterOrder(C) {
  let g = C.map((_, i) => [i]);
  const d = (a, b) => { let s = 0; for (const i of a) for (const j of b) s += 1 - C[i][j]; return s / (a.length * b.length); };
  while (g.length > 1) {
    let best = [Infinity, 0, 1];
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const x = d(g[i], g[j]); if (x < best[0]) best = [x, i, j]; }
    const [, i, j] = best;
    g = [...g.filter((_, k) => k !== i && k !== j), [...g[i], ...g[j]]];
  }
  return g[0] ?? [];
}
export function corrMatrix(cols) {
  return cols.map((a, i) => cols.map((b, j) => (i === j ? 1 : corr(a, b))));
}

/** Average correlation between all pairs over a trailing window, sampled every `step` days. */
export function avgCorrelation(data, assets, win = 126, step = 21) {
  const out = [];
  for (let t = data.dates.length; t >= win; t -= step) {
    const live = assets.filter((a) => a.r[t - win] != null);
    if (live.length < 3) break;
    const C = corrMatrix(live.map((a) => a.r.slice(t - win, t)));
    let s = 0, n = 0;
    C.forEach((r, i) => r.forEach((x, j) => { if (j < i) { s += x; n++; } }));
    out.push({ date: data.dates[t - 1], value: s / n });
  }
  return out.reverse();
}
