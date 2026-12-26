// Plain statistics on arrays of simple returns. No market data or UI in here.
export const DAYS = 252;

export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => sum(a) / a.length;
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export function cov(a, b) {
  const ma = mean(a), mb = mean(b);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (a.length - 1);
}
export const std = (a) => Math.sqrt(cov(a, a));
export const beta = (a, m) => cov(a, m) / cov(m, m);
export function corr(a, b) {
  const d = std(a) * std(b);
  return d > 0 ? cov(a, b) / d : 0;
}
export const annVol = (a, perYear = DAYS) => std(a) * Math.sqrt(perYear);

/** Compound growth of 1 unit; same length as the input. */
export function growth(r) {
  let v = 1;
  return r.map((x) => (v *= 1 + x));
}
export function cagr(r, perYear = DAYS) {
  let l = 0;
  for (const x of r) l += Math.log1p(x);
  return Math.expm1((l * perYear) / r.length);
}
/** Worst peak-to-trough loss, as a negative number. Counts losses from the starting value. */
export function maxDrawdown(r) {
  let v = 1, peak = 1, worst = 0;
  for (const x of r) {
    v *= 1 + x;
    if (v > peak) peak = v;
    if (v / peak - 1 < worst) worst = v / peak - 1;
  }
  return worst;
}
export function sharpe(r, rf, perYear = DAYS) {
  const ex = r.map((x, i) => x - rf[i]);
  const s = std(ex);
  return s > 0 ? (mean(ex) / s) * Math.sqrt(perYear) : 0;
}

/** Solve Ax=b for symmetric positive definite A, via Cholesky. */
export function cholesky(A) {
  const n = A.length, L = A.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (!(s > 0)) throw new Error("matrix is not positive definite");
        L[i][i] = Math.sqrt(s);
      } else L[i][j] = s / L[j][j];
    }
  return L;
}
export function cholSolve(L, b) {
  const n = L.length, x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i] -= L[i][k] * x[k];
    x[i] /= L[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k];
    x[i] /= L[i][i];
  }
  return x;
}

/**
 * OLS of y on an intercept plus the columns in xs, with Newey-West errors.
 * Those stay valid when returns are autocorrelated or change in volatility,
 * which ordinary errors do not. Returns coef[0] = intercept (alpha).
 */
export function ols(y, xs, lags = 3) {
  const n = y.length, X = y.map((_, t) => [1, ...xs.map((c) => c[t])]), k = xs.length + 1;
  const zero = () => Array.from({ length: k }, () => new Array(k).fill(0));
  const XX = zero(), Xy = new Array(k).fill(0);
  for (let t = 0; t < n; t++)
    for (let i = 0; i < k; i++) {
      Xy[i] += X[t][i] * y[t];
      for (let j = 0; j < k; j++) XX[i][j] += X[t][i] * X[t][j];
    }
  const L = cholesky(XX), coef = Array.from(cholSolve(L, Xy));
  const e = y.map((v, t) => v - dot(X[t], coef));
  const S = zero();
  for (let l = 0; l <= lags; l++) {
    const w = l === 0 ? 1 : 1 - l / (lags + 1);
    for (let t = l; t < n; t++) {
      const ee = w * e[t] * e[t - l];
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++)
          S[i][j] += l === 0 ? ee * X[t][i] * X[t][j] : ee * (X[t][i] * X[t - l][j] + X[t - l][i] * X[t][j]);
    }
  }
  const inv = zero();
  for (let j = 0; j < k; j++) {
    const c = cholSolve(L, Array.from({ length: k }, (_, i) => +(i === j)));
    for (let i = 0; i < k; i++) inv[i][j] = c[i];
  }
  const se = coef.map((_, i) => {
    let v = 0;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) v += inv[i][a] * S[a][b] * inv[b][i];
    return Math.sqrt((v * n) / (n - k));
  });
  const my = mean(y);
  const r2 = 1 - sum(e.map((x) => x * x)) / sum(y.map((v) => (v - my) ** 2));
  return { coef, se, t: coef.map((c, i) => c / se[i]), r2 };
}
