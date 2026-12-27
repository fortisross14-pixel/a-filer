import { SIGNALS, snapshot, price, monthOf } from "./market.js";

/**
 * Starting settings. The two signals come from 1927-2007 evidence (past-year winners, last-month losers),
 * chosen before looking at the months being tested.
 */
export const DEFAULTS = { brain: "rules", money: 100000, count: 20, weights: { year: 2, quarter: 0, month: 1, week: 0, calm: 0 }, sector: 5, size: "equal", brake: "off", stop: 0, cost: 5 };

/** Ranked shopping list for a snapshot: [{ i, score, w }], weights adding to 1. */
export function choose(snap, cfg) {
  const per = {}, out = [], n = snap.list.length, score = new Float64Array(n), used = SIGNALS.map((g, k) => [cfg.weights[g.id] ?? 0, snap.rank[k]]).filter(([w]) => w);
  for (const [w, r] of used) for (let i = 0; i < n; i++) score[i] += w * r[i];
  if (cfg.brain !== "rules") { fill(snap[cfg.brain]); return weigh(); }
  // Sorting only the best few hundred is several times faster; the full list is the fallback when a sector limit bites hard.
  const cut = Float64Array.from(score).sort()[Math.max(0, n - Math.max(120, cfg.count * 3))];
  const byScore = (l) => l.sort((a, b) => score[b] - score[a] || (snap.list[a].id < snap.list[b].id ? -1 : 1));
  const top = [], rest = [];
  for (let i = 0; i < n; i++) (score[i] >= cut ? top : rest).push(i);
  fill(byScore(top));
  if (out.length < cfg.count && rest.length) fill(byScore(rest));
  function fill(order) {
    for (const i of order) {
      if (out.length === cfg.count) break;
      const sec = snap.list[i].sector;
      if (cfg.sector && (per[sec] ?? 0) >= cfg.sector) continue;
      per[sec] = (per[sec] ?? 0) + 1;
      out.push({ i, score: score[i], w: 1 });
    }
  }
  return weigh();
  function weigh() {
    if (cfg.size === "calm") for (const x of out) x.w = 1 / Math.max(0.004, -snap.raw[4][x.i]);
    const sum = out.reduce((s, x) => s + x.w, 0);
    for (const x of out) x.w /= sum;
    return out;
  }
}
export const inCash = (snap, cfg) => cfg.brake === "on" && !snap.up;

/** Return over the month after buying and selling costs. Matches the last point of play(). */
export function monthReturn(mk, snap, cfg) {
  if (inCash(snap, cfg)) return snap.cash;
  if (cfg.stop) { const v = play(mk, snap, cfg).value; return v.at(-1) / cfg.money - 1; }
  const c = cfg.cost / 1e4; let g = 0;
  for (const x of choose(snap, cfg)) g += x.w * (1 + snap.got[x.i]);
  return g * (1 - c) * (1 - c) - 1;
}

/** Day by day: what the money was worth, and how each holding did. */
export function play(mk, snap, cfg) {
  const { t, end, list } = snap, days = end - t, c = cfg.cost / 1e4, value = [cfg.money], picks = choose(snap, cfg);
  if (inCash(snap, cfg)) {
    for (let d = 1; d <= days; d++) value.push(cfg.money * (1 + mk.cash[t + d + 1] - mk.cash[t + 1]));
    return { cash: true, value, picks: picks.map((x) => ({ ...x, stock: list[x.i], put: 0, path: [], gain: 0, ret: 0 })) };
  }
  const held = picks.map((x) => {
    const s = list[x.i], put = cfg.money * x.w, p0 = price(s, t), path = [put]; let v = put * (1 - c), sold = null, hit = false, last = p0;
    const shares = v;
    for (let d = 1; d <= days; d++) {
      if (sold == null) {
        const p = price(s, t + d); if (Number.isFinite(p)) last = p;
        v = shares * Math.exp(last - p0);
        if (hit) { sold = t + d; v *= 1 - c; } // the stop was hit at yesterday's close, so it sells at today's
        else if (cfg.stop && Math.exp(last - p0) <= 1 - cfg.stop / 100) hit = true;
      }
      if (d === days && sold == null) v *= 1 - c;
      path.push(v);
    }
    return { ...x, stock: s, put, path, sold, gain: path.at(-1) - put, ret: path.at(-1) / put - 1 };
  });
  for (let d = 1; d <= days; d++) value.push(held.reduce((a, h) => a + h.path[d], 0));
  return { cash: false, value, picks: held };
}

/** Why a share was picked, in words: the signals that pushed it up most. A learned model has no such answer, so it gets the facts. */
export function reasons(snap, cfg, i) {
  if (cfg.brain !== "rules") return [0, 2].map((k) => SIGNALS[k].say(snap.raw[k][i]));
  return SIGNALS.map((g, k) => ({ g, k, push: (cfg.weights[g.id] ?? 0) * snap.rank[k][i], w: cfg.weights[g.id] ?? 0 })).filter((x) => x.w).sort((a, b) => b.push - a.push).slice(0, 2).map((x) => x.g.say(snap.raw[x.k][i]));
}

export function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
/** Share of random baskets of the same size that the picks beat, before costs. */
export function luck(snap, cfg, tries = 2000) {
  const n = snap.list.length, k = Math.min(cfg.count, n), u = rng(snap.t), mine = choose(snap, cfg).reduce((s, x) => s + x.w * snap.got[x.i], 0), ix = Array.from({ length: n }, (_, i) => i); let won = 0;
  for (let a = 0; a < tries; a++) {
    let s = 0;
    for (let j = 0; j < k; j++) { const r = j + Math.floor(u() * (n - j)); [ix[j], ix[r]] = [ix[r], ix[j]]; s += snap.got[ix[j]]; }
    if (mine > s / k) won++;
  }
  return won / tries;
}

export function history(mk, starts, cfg) {
  return starts.filter(({ t }) => cfg.brain === "rules" || snapshot(mk, t)[cfg.brain].length).map(({ t, month }) => { const s = snapshot(mk, t); return { t, month, ret: monthReturn(mk, s, cfg), spy: s.spy, avg: s.avg, cash: inCash(s, cfg) }; });
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
/** Average monthly lead, and that lead divided by its uncertainty. */
export function lead(rows, against = "spy") {
  const x = rows.map((r) => r.ret - r[against]), m = mean(x), sd = Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1));
  return { mean: m, t: sd > 0 ? (m / sd) * Math.sqrt(x.length) : 0, won: x.filter((v) => v > 0).length };
}

/** Try many settings on the chosen months, then see how each did in every earlier month. */
export function tune(mk, starts, chosen, cfg, tries = 300) {
  const first = Math.min(...chosen), a = starts.filter((s) => chosen.includes(s.month)), b = starts.filter((s) => s.month < first), u = rng(7), pick = (l) => l[Math.floor(u() * l.length)], seen = new Set(), rows = [];
  const test = (weights, count) => {
    const c = { ...cfg, weights, count }, A = history(mk, a, c), B = history(mk, b, c);
    rows.push({ weights, count, on: mean(A.map((r) => r.ret - r.spy)), before: mean(B.map((r) => r.ret - r.spy)) });
  };
  test(cfg.weights, cfg.count); seen.add(JSON.stringify([cfg.weights, cfg.count]));
  for (let g = 0; rows.length < tries && g < tries * 20; g++) {
    const w = Object.fromEntries(SIGNALS.map((s) => [s.id, pick([-1, 0, 0, 1, 2])])), k = pick([10, 20, 30, 50]), key = JSON.stringify([w, k]);
    if (seen.has(key) || !Object.values(w).some(Boolean)) continue;
    seen.add(key); test(w, k);
  }
  const best = rows.reduce((m, r) => (r.on > m.on ? r : m)), order = ranksDesc(rows, best), ma = mean(rows.map((r) => r.on)), mb = mean(rows.map((r) => r.before));
  let sab = 0, saa = 0, sbb = 0; for (const r of rows) { sab += (r.on - ma) * (r.before - mb); saa += (r.on - ma) ** 2; sbb += (r.before - mb) ** 2; }
  return { rows, best, place: order, corr: sab / Math.sqrt(saa * sbb), months: a.length, earlier: b.length, from: b[0]?.month, to: b.at(-1)?.month, good: rows.filter((r) => r.on > 0).length, goodBefore: rows.filter((r) => r.before > 0).length };
}
const ranksDesc = (rows, best) => rows.filter((r) => r.before > best.before).length + 1;

/** Each signal on its own, over all months, against the average company it could have picked. */
export const alone = (mk, starts, cfg) => SIGNALS.flatMap((g) => [1, -1].map((side) => { const h = history(mk, starts, { ...cfg, weights: { [g.id]: side } }); return { id: g.id, side, name: g.name, ...lead(h, "avg"), spy: lead(h).mean, n: h.length }; }));
export { monthOf };
