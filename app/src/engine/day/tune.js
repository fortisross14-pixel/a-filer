import { run } from "./sim.js";

/** Settings to try. Times shorter than a bar cannot be told apart, so they are merged. */
export function gridFor(param, size) {
  if (param.unit !== "min" || !size) return param.grid;
  if (param.id === "before") return param.grid.filter((v) => (size < 60 ? v % size === 0 : v % 60 === 30));
  return [...new Set(param.grid.map((v) => Math.ceil(v / size) * size))];
}

/** Every combination of two settings, the rest held fixed. Bars wider than a setting make some rows identical. */
export function sweep(sessions, rule, p, acct, [a, b] = rule.sweep) {
  const A = rule.params.find((x) => x.id === a), B = rule.params.find((x) => x.id === b);
  const cells = [], size = sessions[0].size;
  const xs = gridFor(A, size), ys = gridFor(B, size);
  for (const y of ys) for (const x of xs) cells.push({ x, y, ...run(sessions, rule, { ...p, [a]: x, [b]: y }, acct) });
  return { a: A, b: B, xs, ys, cells };
}
export const total = (r) => r.reduce((v, x) => v * (1 + x), 1) - 1;

/** Tune on the first part, then look at what the winner did afterwards. */
export function splitTest(cells, at) {
  const rows = cells.map((c) => ({ x: c.x, y: c.y, before: total(c.rets.slice(0, at)), after: total(c.rets.slice(at)) }));
  const best = rows.reduce((m, r) => (r.before > m.before ? r : m));
  return { rows, best, better: rows.filter((r) => r.after > best.after).length };
}

/** Re-tune as you go: each block trades the setting that had done best on everything before it. */
export function walkForward(cells, blocks = 20) {
  const n = cells[0].rets.length, first = Math.floor(n * 0.3), size = Math.max(1, Math.ceil((n - first) / blocks)), rets = [], picks = [];
  for (let s = first; s < n; s += size) {
    let best = null, top = -Infinity;
    for (const c of cells) { const v = total(c.rets.slice(0, s)); if (v > top) { top = v; best = c; } }
    picks.push({ from: s, x: best.x, y: best.y });
    rets.push(...best.rets.slice(s, s + size));
  }
  return { first, rets, picks };
}

/** Best t-value you would expect from n strategies with no edge at all (Bailey and Lopez de Prado, 2014). */
export function luckyBest(n) {
  if (n < 2) return 0;
  return 0.42278 * inverseNormal(1 - 1 / n) + 0.57722 * inverseNormal(1 - 1 / (n * Math.E));
}
export function inverseNormal(p) {
  let lo = -9, hi = 9;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (normal(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Share of a bell curve below x. */
export function normal(x) {
  const z = Math.abs(x), t = 1 / (1 + 0.2316419 * z);
  const q = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - q : q;
}
