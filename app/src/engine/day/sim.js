/**
 *  Account settings: risk = share of the account lost if a stop is hit, lev = most borrowed, cost = basis points per side,
 *  trend = "with": only buy above and only short below the 200-day average, mood = "wild" | "calm": only trade when recent ranges are wider or narrower than usual */
export const ACCOUNT = { money: 10000, risk: 0.01, lev: 1, cost: 2, side: "both", trend: "any", mood: "any" };

/**
 * Trade one session. Where a bar's shape leaves the order of events unknown, the worse one is assumed.
 * Returns the day's return on the account, its trades, and (if log) everything needed to replay it.
 */
export function tradeDay(day, past, rule, p, acct, log = false) {
  const step = rule.plan(day, past, p), fee = acct.cost / 1e4, trades = [], lines = [];
  let eq = 1, pos = null, resting = [], path = log ? [] : null;
  if ((acct.mood === "wild" && day.wild !== true) || (acct.mood === "calm" && day.wild !== false)) return { ret: 0, trades, ...(log && { lines, path: day.c.map(() => 1), idle: true }) };
  const allowed = (s) => (acct.trend !== "with" || (day.above != null && (s > 0) === day.above)) && sideOk(s);
  const sideOk = (s) => acct.side === "both" || (acct.side === "long" ? s > 0 : s < 0);

  const open = (o, px, i, when) => {
    const entry = px * (1 + o.enter * fee), gap = o.stop != null ? (o.enter * (px - o.stop)) / px : null;
    if (gap != null && gap <= 0) return; // the open jumped past the stop: no trade
    const size = gap ? Math.min(acct.lev, acct.risk / gap) : acct.lev;
    pos = { side: o.enter, entry, raw: px, size, stop: o.stop ?? null, target: o.target ?? null, i, eq, why: o.why, when };
    resting = [];
  };
  const close = (px, i, why, when) => {
    const exit = px * (1 - pos.side * fee), ret = pos.size * pos.side * (exit / pos.entry - 1);
    const gross = pos.size * pos.side * (px / pos.raw - 1);
    eq = Math.max(0, eq + pos.eq * ret);
    trades.push({ side: pos.side, size: pos.size, entry: pos.raw, exit: px, i: pos.i, j: i, ret, gross, why: pos.why, whyOut: why, stop: pos.stop, target: pos.target, whenIn: pos.when, whenOut: when, eqIn: pos.eq });
    pos = null;
  };
  const take = (orders, i) => {
    let market = null, out = null;
    for (const o of orders) {
      if (o.line) { if (log) lines.push({ name: o.line[0], y: o.line[1], i }); }
      else if (o.cancel) resting = [];
      else if (o.exit) out = o;
      else if (o.at != null) { if (allowed(o.enter)) resting.push(o); }
      else market = o;
    }
    return { market, out };
  };

  let todo = take(step(-1, 0), -1);
  for (let i = 0; i < day.n && eq > 0; i++) {
    const O = day.o[i], H = day.h[i], L = day.l[i], C = day.c[i];
    if (pos && (todo.out || (todo.market && todo.market.enter !== pos.side))) close(O, i, todo.out?.why ?? "Signal reversed", "open");
    if (!pos && todo.market && allowed(todo.market.enter)) open(todo.market, O, i, "open");

    if (!pos && resting.length) {
      const hit = resting.filter((o) => (o.enter > 0 ? H >= o.at : L <= o.at));
      if (hit.length) {
        // both sides touched in one bar: the order is unknown, so take the one that ended worse
        const fill = (o) => (o.enter > 0 ? Math.max(O, o.at) : Math.min(O, o.at));
        hit.sort((a, b) => a.enter * (C / fill(a) - 1) - b.enter * (C / fill(b) - 1));
        open(hit[0], fill(hit[0]), i, "in");
      }
    }
    if (pos) {
      const s = pos.side, fresh = pos.i === i && pos.when === "in";
      const stopped = pos.stop != null && (s > 0 ? L <= pos.stop : H >= pos.stop);
      const won = pos.target != null && (s > 0 ? H >= pos.target : L <= pos.target);
      if (stopped) close(fresh ? pos.stop : s > 0 ? Math.min(O, pos.stop) : Math.max(O, pos.stop), i, "Stop loss hit", "in");
      else if (won) close(fresh ? pos.target : s > 0 ? Math.max(O, pos.target) : Math.min(O, pos.target), i, "Take profit reached", "in");
    }
    if (pos && i === day.n - 1) close(C, i, "End of the day", "close");
    if (log) path.push(pos ? eq + pos.eq * pos.size * pos.side * ((C * (1 - pos.side * fee)) / pos.entry - 1) : eq);
    todo = i < day.n - 1 ? take(step(i, pos ? pos.side : 0), i) : { };
  }
  return { ret: eq - 1, trades, ...(log && { lines, path }) };
}

/** Run every session in turn. from/to are session indexes. */
export function run(sessions, rule, p, acct, from = 0, to = sessions.length) {
  const rets = [], trades = [];
  for (let k = from; k < to; k++) {
    const r = tradeDay(sessions[k], sessions.slice(Math.max(0, k - 40), k), rule, p, acct);
    rets.push(r.ret);
    for (const t of r.trades) trades.push({ day: k, ret: t.ret, gross: t.gross, size: t.size, side: t.side });
  }
  return { rets, trades };
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export function tValue(r) {
  const m = mean(r), v = mean(r.map((x) => (x - m) ** 2));
  return v > 1e-18 ? (m / Math.sqrt(v)) * Math.sqrt(r.length - 1) : 0;
}
export function summary(rets, trades, perYear = 252) {
  let v = 1, peak = 1, dd = 0;
  for (const r of rets) { v *= 1 + r; peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); }
  const won = trades.filter((t) => t.ret > 0), lost = trades.filter((t) => t.ret <= 0), size = mean(trades.map((t) => t.size));
  const m = mean(rets), sd = Math.sqrt(mean(rets.map((x) => (x - m) ** 2)));
  return {
    total: v - 1, perYear: v > 0 ? v ** (perYear / rets.length) - 1 : -1, maxDD: dd, t: tValue(rets), sharpe: sd > 0 ? (m / sd) * Math.sqrt(perYear) : 0,
    trades: trades.length, winRate: won.length / (trades.length || 1), avgWin: mean(won.map((t) => t.ret)), avgLoss: mean(lost.map((t) => t.ret)),
    // average move captured per trade before costs, in basis points of the money traded
    edge: size ? (mean(trades.map((t) => t.gross)) / size) * 1e4 : 0,
  };
}
