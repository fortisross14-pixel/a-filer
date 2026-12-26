import { beta, cagr, cov, mean } from "./stats.js";
import { shrunkCov } from "./covariance.js";
import { minVariance, riskParity, maxSharpe } from "./optimize.js";

/**
 * A strategy sees only past returns and answers with weights.
 *   cols[i]  returns of asset i over the lookback window (oldest first)
 *   mkt, rf  market and cash returns over the same window
 * Weights need not sum to 1: the rest sits in cash, a negative rest is borrowed.
 */
const year = (a) => a.slice(-252);
const third = (n) => Math.max(1, Math.round(n / 3));
const equalOn = (n, idx) => { const w = new Array(n).fill(0); idx.forEach((i) => (w[i] = 1 / idx.length)); return w; };
const order = (v) => v.map((_, i) => i).sort((a, b) => v[a] - v[b]);

/**
 * Betas pulled towards the group average, by however much of the spread between
 * them is explained by estimation noise (Vasicek, 1973).
 */
export function steadyBetas(cols, mkt) {
  const b = cols.map((c) => beta(c, mkt)), avg = mean(b), n = b.length, vm = cov(mkt, mkt);
  const noise = cols.map((c, i) => (cov(c, c) - b[i] ** 2 * vm) / (vm * (mkt.length - 2)));
  const spread = Math.max(0, cov(b, b) - mean(noise));
  return n < 2 ? b : b.map((x, i) => avg + (spread / (spread + noise[i])) * (x - avg));
}

export const STRATEGIES = [
  {
    id: "neutral", name: "Beta offset", short: "Low-beta long, high-beta short",
    what: "The MBA idea taken all the way: buy the lowest-beta third, and short just enough of the highest-beta third to cancel the market.",
    weights({ cols, mkt }) {
      const b = steadyBetas(cols.map(year), year(mkt));
      const o = order(b), k = third(b.length), w = new Array(b.length).fill(0);
      const lo = o.slice(0, k), hi = o.slice(-k);
      const bl = mean(lo.map((i) => b[i])), bh = mean(hi.map((i) => b[i]));
      // Scaling both sides to a beta of 1 (as in the research papers) needs unlimited
      // borrowing when the low betas approach zero, as they did in 2000. This never does.
      const short = bh > 0 ? Math.min(1, Math.max(0, bl / bh)) : 0;
      lo.forEach((i) => (w[i] += 1 / k));
      hi.forEach((i) => (w[i] -= short / k));
      return w;
    },
  },
  {
    id: "lowbeta", name: "Low beta", short: "Lowest-beta third",
    what: "Hold only the third with the lowest beta, equally weighted. No shorting.",
    weights({ cols, mkt }) {
      const b = cols.map((c) => beta(year(c), year(mkt)));
      return equalOn(b.length, order(b).slice(0, third(b.length)));
    },
  },
  {
    id: "minvar", name: "Minimum variance", short: "Lowest-risk mix",
    what: "The long-only mix with the lowest predicted risk, using shrunk correlations and at most 40% in one holding.",
    weights: ({ cols }) => minVariance(shrunkCov(cols.map(year)).S, { cap: 0.4 }),
  },
  {
    id: "parity", name: "Risk parity", short: "Equal risk each",
    what: "Every holding contributes the same amount of risk, so calm ones get more money.",
    weights: ({ cols }) => riskParity(shrunkCov(cols.map(year)).S),
  },
  {
    id: "momentum", name: "Momentum", short: "Recent winners",
    what: "Hold the third with the best return over the past year, skipping the latest month.",
    weights({ cols }) {
      const r = cols.map((c) => cagr(c.slice(-252, -21)));
      return equalOn(r.length, order(r).slice(-third(r.length)));
    },
  },
  {
    id: "trend", name: "Trend", short: "Cash when falling",
    what: "Equal weights, but any holding that did worse than cash over the past year is swapped for cash.",
    weights({ cols, rf }) {
      const cash = cagr(year(rf));
      return cols.map((c) => (cagr(year(c)) > cash ? 1 / cols.length : 0));
    },
  },
  {
    id: "besthist", name: "Best past Sharpe", short: "The textbook optimum",
    what: "The textbook optimum: whichever mix had the best return for its risk over the past three years. Included to show what chasing history does.",
    weights({ cols, rf }) {
      const r = mean(rf);
      return maxSharpe(shrunkCov(cols).S, cols.map((c) => mean(c) - r)) ?? new Array(cols.length).fill(0);
    },
  },
  {
    id: "equal", name: "Equal weight", short: "Same amount in each",
    what: "The same amount in everything. The baseline that clever methods must beat.",
    weights: ({ cols }) => new Array(cols.length).fill(1 / cols.length),
  },
];
