import { mean } from "./stats.js";

/**
 * Ledoit-Wolf shrinkage towards a constant-correlation matrix
 * ("Honey, I Shrunk the Sample Covariance Matrix", 2004).
 *
 * Raw historical covariances are full of estimation noise, and an optimiser
 * seeks out exactly the pairs whose risk was underestimated. Shrinking pulls
 * extreme correlations towards the average by an amount the data chooses.
 *
 * cols: one array of returns per asset. Returns { S, shrink } (per-period units).
 */
export function shrunkCov(cols) {
  const n = cols.length, T = cols[0].length;
  const X = cols.map((c) => { const m = mean(c); return Float64Array.from(c, (v) => v - m); });
  const S = X.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = 0;
      for (let t = 0; t < T; t++) s += X[i][t] * X[j][t];
      S[i][j] = S[j][i] = s / T;
    }
  if (n === 1) return { S, shrink: 0 };
  const sd = S.map((r, i) => Math.sqrt(r[i]));
  let rbar = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) rbar += S[i][j] / (sd[i] * sd[j]);
  rbar /= (n * (n - 1)) / 2;

  let pi = 0, rho = 0, gamma = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const f = i === j ? S[i][i] : rbar * sd[i] * sd[j];
      gamma += (f - S[i][j]) ** 2;
      let p = 0, thI = 0, thJ = 0;
      for (let t = 0; t < T; t++) {
        const d = X[i][t] * X[j][t] - S[i][j];
        p += d * d;
        thI += (X[i][t] ** 2 - S[i][i]) * d;
        thJ += (X[j][t] ** 2 - S[j][j]) * d;
      }
      pi += p / T;
      rho += i === j ? p / T : (rbar / 2) * ((sd[j] / sd[i]) * (thI / T) + (sd[i] / sd[j]) * (thJ / T));
    }
  const shrink = gamma > 0 ? Math.max(0, Math.min(1, (pi - rho) / gamma / T)) : 0;
  const k = T / (T - 1); // match the unbiased convention used in stats.js
  return {
    shrink,
    S: S.map((row, i) =>
      Float64Array.from(row, (s, j) => k * (i === j ? s : shrink * rbar * sd[i] * sd[j] + (1 - shrink) * s))),
  };
}

export const matVec = (S, w) => S.map((row) => { let s = 0; for (let j = 0; j < w.length; j++) s += row[j] * w[j]; return s; });
export const variance = (S, w) => { const m = matVec(S, w); return m.reduce((s, x, i) => s + x * w[i], 0); };
/** Share of total variance each holding is responsible for. Sums to 1. */
export function riskShares(S, w) {
  const m = matVec(S, w), v = m.reduce((s, x, i) => s + x * w[i], 0);
  return m.map((x, i) => (x * w[i]) / v);
}
