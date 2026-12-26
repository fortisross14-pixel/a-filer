import { cholesky, cholSolve } from "./stats.js";

/**
 * Convex QP:  minimise 0.5 x'Px + q'x   subject to  lo <= Ax <= hi.
 * Operator-splitting method (the algorithm behind OSQP), sized for a few dozen assets.
 */
export function solveQP(P, q, A, lo, hi, { iters = 6000, tol = 1e-7 } = {}) {
  const n = q.length, m = A.length, sigma = 1e-7, relax = 1.6;
  let scale = 0;
  for (let i = 0; i < n; i++) scale += P[i][i] / n;
  if (!(scale > 0)) scale = 1;
  const Ps = P.map((r) => Array.from(r, (v) => v / scale)), qs = q.map((v) => v / scale);

  let rho = 0.5, L, R;
  const factor = () => {
    R = lo.map((l, i) => (hi[i] - l < 1e-12 ? rho * 1e3 : rho));
    L = cholesky(Ps.map((row, i) => row.map((v, j) => {
      let s = v + (i === j ? sigma : 0);
      for (let r = 0; r < m; r++) s += R[r] * A[r][i] * A[r][j];
      return s;
    })));
  };
  factor();
  let x = new Float64Array(n), z = lo.map((l, i) => Math.min(hi[i], Math.max(l, 0))), y = new Array(m).fill(0);
  let ok = false;
  for (let it = 1; it <= iters; it++) {
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = sigma * x[i] - qs[i];
    for (let r = 0; r < m; r++) {
      const g = R[r] * z[r] - y[r];
      for (let i = 0; i < n; i++) rhs[i] += A[r][i] * g;
    }
    const xt = cholSolve(L, rhs);
    for (let i = 0; i < n; i++) x[i] = relax * xt[i] + (1 - relax) * x[i];
    for (let r = 0; r < m; r++) {
      let ax = 0;
      for (let i = 0; i < n; i++) ax += A[r][i] * xt[i];
      const v = relax * ax + (1 - relax) * z[r];
      const zn = Math.min(hi[r], Math.max(lo[r], v + y[r] / R[r]));
      y[r] += R[r] * (v - zn);
      z[r] = zn;
    }
    if (it % 25 === 0) {
      let prim = 0, dual = 0;
      for (let r = 0; r < m; r++) {
        let ax = 0;
        for (let i = 0; i < n; i++) ax += A[r][i] * x[i];
        prim = Math.max(prim, Math.abs(ax - z[r]));
      }
      for (let i = 0; i < n; i++) {
        let g = qs[i];
        for (let j = 0; j < n; j++) g += Ps[i][j] * x[j];
        for (let r = 0; r < m; r++) g += A[r][i] * y[r];
        dual = Math.max(dual, Math.abs(g));
      }
      if (prim < tol && dual < tol * 10) { ok = true; break; }
      const ratio = Math.sqrt(prim / (dual + 1e-12));
      if (it % 100 === 0 && (ratio > 5 || ratio < 0.2)) {
        rho = Math.min(1e4, Math.max(1e-4, rho * Math.min(10, Math.max(0.1, ratio))));
        factor();
      }
    }
  }
  return { x: Array.from(x), ok };
}

const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const tidy = (w) => w.map((v) => (Math.abs(v) < 1e-5 ? 0 : v));

/**
 * Lowest-variance fully invested, long-only mix.
 * With betas and targetBeta, also forces the mix to that market beta.
 * Returns null when the constraints cannot all hold.
 */
export function minVariance(S, { cap = 1, betas = null, targetBeta = null } = {}) {
  const n = S.length, c = Math.max(cap, 1 / n);
  const A = [new Array(n).fill(1), ...eye(n)], lo = [1, ...new Array(n).fill(0)], hi = [1, ...new Array(n).fill(c)];
  if (betas) { A.push(betas); lo.push(targetBeta); hi.push(targetBeta); }
  if (betas) {
    const [min, max] = betaRange(betas, c);
    if (targetBeta < min - 1e-9 || targetBeta > max + 1e-9) return null;
  }
  const { x, ok } = solveQP(S, new Array(n).fill(0), A, lo, hi);
  return ok ? tidy(x) : null;
}

/** Lowest and highest beta reachable long-only under a per-holding cap. */
export function betaRange(betas, cap) {
  const c = Math.max(cap, 1 / betas.length);
  const fill = (b) => { let left = 1, s = 0; for (const v of b) { const w = Math.min(c, left); s += w * v; left -= w; } return s; };
  const up = [...betas].sort((a, b) => a - b);
  return [fill(up), fill(up.slice().reverse())];
}

/**
 * Where should new money go to cut the risk of what is already held?
 * base = current holdings in currency over the candidates' covariance block:
 * cross[i] = covariance of candidate i with the existing portfolio (in currency).
 */
export function bestAdditions(S, cross, budget, cap = 0.5) {
  const n = S.length;
  const { x, ok } = solveQP(S, cross.map((c) => c / budget),
    [new Array(n).fill(1), ...eye(n)], [1, ...new Array(n).fill(0)], [1, ...new Array(n).fill(cap)]);
  return ok ? tidy(x).map((v) => v * budget) : null;
}

/** Risk parity: every holding contributes the same share of variance. */
export function riskParity(S) {
  const n = S.length;
  let x = S.map((r, i) => 1 / Math.sqrt(r[i]));
  for (let it = 0; it < 500; it++) {
    let move = 0;
    for (let i = 0; i < n; i++) {
      let a = 0;
      for (let j = 0; j < n; j++) if (j !== i) a += S[i][j] * x[j];
      const v = (-a + Math.sqrt(a * a + (4 * S[i][i]) / n)) / (2 * S[i][i]);
      move = Math.max(move, Math.abs(v - x[i]) / v);
      x[i] = v;
    }
    if (move < 1e-10) break;
  }
  const s = x.reduce((a, b) => a + b, 0);
  return x.map((v) => v / s);
}

/** Long-only mix with the best Sharpe ratio for the given expected excess returns. */
export function maxSharpe(S, mu) {
  const n = S.length, best = Math.max(...mu);
  if (best <= 0) return null;
  const m = mu.map((v) => v / best);
  const { x, ok } = solveQP(S, new Array(n).fill(0), [m, ...eye(n)], [1, ...new Array(n).fill(0)], [1, ...new Array(n).fill(1e6)]);
  if (!ok) return null;
  const s = x.reduce((a, b) => a + Math.max(b, 0), 0);
  return tidy(x.map((v) => Math.max(v, 0) / s));
}
