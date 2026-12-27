/**
 * Day-trading rules. A rule is asked for orders after each bar closes.
 *
 *   plan(day, past, p) -> step(i, pos)
 *     i = -1  before the first trade: only the opening price day.o[0] is known
 *     i >= 0  bars 0..i have closed. Orders returned work from bar i+1 on.
 *     past    earlier sessions, newest last
 *
 * Orders:  { enter: 1|-1, at?, stop?, target?, why }   at = resting stop order; without it, buy/sell at the next open
 *          { exit: true, why }      close at the next open
 *          { cancel: true }         drop resting orders
 *          { line: [name, price] }  draw a level on the replay chart
 * Every position is closed by the end of the day.
 */
const range = (id, label, min, max, step, def, unit, help, grid) => ({ id, label, min, max, step, def, unit, help, grid });
const choice = (id, label, options, def, help) => ({ id, label, options, def, help });

export const RULES = [
  {
    id: "orb", name: "Opening range breakout", intraday: true,
    what: "Mark the high and low of the first minutes. Buy if price breaks above, sell short if it breaks below. One trade a day.",
    idea: "Opening news takes time to be absorbed, so an early break can keep going.",
    params: [
      range("mins", "Opening range", 5, 120, 5, 30, "min", "How long to watch before trading", [5, 10, 15, 30, 45, 60, 90, 120]),
      range("stop", "Stop loss", 0.25, 1.5, 0.25, 1, "× range", "Distance from entry; 1 = the other side of the range", [0.25, 0.5, 0.75, 1, 1.25, 1.5]),
      range("target", "Take profit", 0, 10, 0.5, 0, "× stop", "0 = hold until the close", [0, 1, 1.5, 2, 3, 5, 10]),
    ],
    sweep: ["mins", "stop"],
    plan(day, past, p) {
      let hi = -Infinity, lo = Infinity, set = false;
      return (i) => {
        if (i < 0 || set) return [];
        hi = Math.max(hi, day.h[i]); lo = Math.min(lo, day.l[i]);
        if (day.t[i] + day.size - day.open < p.mins || i >= day.n - 1) return [];
        set = true;
        const d = Math.max((hi - lo) * p.stop, hi * 1e-4), T = p.target ? d * p.target : null;
        return [{ line: ["Range high", hi] }, { line: ["Range low", lo] },
          { enter: 1, at: hi, stop: hi - d, target: T && hi + T, why: "Price broke above the opening range" },
          { enter: -1, at: lo, stop: lo + d, target: T && lo - T, why: "Price broke below the opening range" }];
      };
    },
  },
  {
    id: "noise", name: "Breakout from the usual", intraday: true,
    what: "Work out how far price normally strays from the open by each time of day. Follow it when it strays further, and leave when it falls back.",
    idea: "From a 2024 paper on SPY by Zarattini, Aziz and Barbon: unusually big moves reflect real demand and tend to run.",
    params: [
      range("days", "Days that define usual", 5, 30, 1, 14, "days", "How many past days to average", [5, 8, 11, 14, 18, 22, 30]),
      range("width", "Width of the usual zone", 0.5, 2.5, 0.25, 1, "×", "Bigger = fewer, stronger signals", [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]),
      range("every", "Check every", 5, 120, 5, 30, "min", "How often to look", [5, 15, 30, 60]),
    ],
    sweep: ["days", "width"],
    plan(day, past, p) {
      if (past.length < p.days) return () => [];
      const recent = past.slice(-p.days), top = Math.max(day.o[0], day.prevClose), bottom = Math.min(day.o[0], day.prevClose);
      return (i, pos) => {
        if (i < 0 || i >= day.n - 1) return [];
        const gone = day.t[i] + day.size - day.open;
        if (gone % Math.max(p.every, day.size)) return [];
        let s = 0, n = 0;
        for (const q of recent) { const k = q.t.indexOf(day.t[i]); if (k >= 0) { s += Math.abs(q.c[k] / q.o[0] - 1); n++; } }
        if (n < p.days / 2) return [];
        const up = top * (1 + (p.width * s) / n), dn = bottom * (1 - (p.width * s) / n), c = day.c[i], w = day.vwap[i], out = [{ line: ["Usual high", up] }, { line: ["Usual low", dn] }];
        if (pos > 0 && c < Math.max(up, w)) out.push({ exit: true, why: "Price fell back inside its usual zone or below the day's average" });
        if (pos < 0 && c > Math.min(dn, w)) out.push({ exit: true, why: "Price rose back inside its usual zone or above the day's average" });
        if (pos <= 0 && c > up && c > w) out.push({ enter: 1, stop: w, why: "Price is unusually high for this time of day" });
        if (pos >= 0 && c < dn && c < w) out.push({ enter: -1, stop: w, why: "Price is unusually low for this time of day" });
        return out;
      };
    },
  },
  {
    id: "late", name: "Morning predicts the close", intraday: true,
    what: "If the market rose from yesterday's close to mid-morning, buy near the end of the day. If it fell, sell short.",
    idea: "From a 2018 study by Gao, Han, Li and Zhou: funds that must rebalance push the last half hour the way the first one went.",
    params: [
      range("morning", "Morning lasts", 30, 120, 30, 30, "min", "How long to measure the morning move", [30, 60, 90, 120]),
      range("before", "Enter before close", 15, 120, 15, 30, "min", "", [15, 30, 45, 60, 90, 120]),
      range("min", "Smallest morning move", 0, 1, 0.1, 0, "× daily range", "Skip quieter mornings", [0, 0.1, 0.2, 0.3, 0.5, 0.75, 1]),
    ],
    sweep: ["before", "min"],
    plan(day, past, p) {
      let sig = null, done = false;
      return (i) => {
        if (i < 0 || done || i >= day.n - 1) return [];
        if (sig == null && day.t[i] + day.size - day.open >= p.morning) sig = (day.c[i] / day.prevClose - 1) / day.atr;
        if (sig == null || day.t[i + 1] < day.end - p.before) return [];
        done = true;
        if (!sig || Math.abs(sig) < p.min) return [];
        return [{ enter: Math.sign(sig), why: sig > 0 ? "The morning was up, so buy into the close" : "The morning was down, so sell into the close" }];
      };
    },
  },
  {
    id: "fade", name: "Return to average", intraday: true,
    what: "When price stretches too far from the day's average price, bet on it coming back. Up to three trades a day.",
    idea: "Short bursts often come from one impatient buyer or seller. Loses badly on days with a real trend.",
    params: [
      range("stretch", "Stretch needed", 1, 4, 0.25, 2, "× spread", "Distance from the average price, in units of today's spread", [1, 1.5, 2, 2.5, 3, 3.5, 4]),
      range("stop", "Stop loss", 0.5, 4, 0.5, 1.5, "× spread", "Extra distance before giving up", [0.5, 1, 1.5, 2, 3, 4]),
      range("wait", "Wait after the open", 15, 120, 15, 60, "min", "", [15, 30, 60, 90, 120]),
    ],
    sweep: ["stretch", "stop"],
    plan(day, past, p) {
      let used = 0;
      return (i, pos) => {
        if (i < 0 || i >= day.n - 1) return [];
        const c = day.c[i], w = day.vwap[i], s = day.spread[i];
        if (pos) return (c - w) * pos >= 0 ? [{ exit: true, why: "Price is back at the day's average" }] : [];
        if (used >= 3 || !(s > 0) || day.t[i] + day.size - day.open < p.wait || day.t[i + 1] > day.end - 60) return [];
        const z = (c - w) / s;
        if (Math.abs(z) < p.stretch) return [];
        used++;
        const side = -Math.sign(z);
        return [{ line: ["Day's average", w] }, { enter: side, stop: c - side * p.stop * s, why: `Price is ${Math.abs(z).toFixed(1)} spreads ${z > 0 ? "above" : "below"} the day's average` }];
      };
    },
  },
  {
    id: "gap", name: "Opening gap",
    what: "Trade at the open when it is far from yesterday's close, either betting the gap closes or that it continues.",
    idea: "Overnight news may be overdone (fade it) or only partly absorbed (follow it). The data decides which.",
    params: [
      choice("mode", "Bet", [["fade", "Gap closes"], ["follow", "Gap continues"]], "fade"),
      range("min", "Smallest gap", 0.1, 1.5, 0.1, 0.3, "× daily range", "Skip smaller gaps", [0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 1.5]),
      range("stop", "Stop loss", 0.25, 2, 0.25, 0.5, "× daily range", "", [0.25, 0.5, 0.75, 1, 1.5, 2]),
    ],
    sweep: ["min", "stop"],
    plan(day, past, p) {
      return (i) => {
        if (i !== -1) return [];
        const o = day.o[0], g = (o / day.prevClose - 1) / day.atr;
        if (Math.abs(g) < p.min) return [{ line: ["Yesterday's close", day.prevClose] }];
        const side = p.mode === "fade" ? -Math.sign(g) : Math.sign(g);
        return [{ line: ["Yesterday's close", day.prevClose] },
          { enter: side, stop: o * (1 - side * p.stop * day.atr), target: p.mode === "fade" ? day.prevClose : null, why: `Opened ${g > 0 ? "above" : "below"} yesterday's close by ${Math.abs(g).toFixed(1)} of a normal day's range` }];
      };
    },
  },
  {
    id: "vol", name: "Big-day breakout",
    what: "Take yesterday's range. If today moves a set share of it away from the open, follow until the close.",
    idea: "Quiet days follow quiet days and wild days arrive in bursts, so a strong start can signal a trend day.",
    params: [
      range("k", "Breakout distance", 0.1, 1.5, 0.1, 0.5, "× yesterday's range", "", [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.25, 1.5]),
      range("stop", "Stop loss", 0, 1.5, 0.25, 0, "× yesterday's range", "0 = no stop, hold until the close", [0, 0.25, 0.5, 0.75, 1, 1.5]),
    ],
    sweep: ["k", "stop"],
    plan(day, past, p) {
      return (i) => {
        if (i !== -1) return [];
        const o = day.o[0], r = day.prevHigh - day.prevLow, up = o + p.k * r, dn = o - p.k * r, s = p.stop * r;
        return [{ line: ["Buy above", up] }, { line: ["Sell below", dn] },
          { enter: 1, at: up, stop: s ? up - s : null, why: "Price rose far enough from the open" },
          { enter: -1, at: dn, stop: s ? dn + s : null, why: "Price fell far enough from the open" }];
      };
    },
  },
  {
    id: "after", name: "Day after a big move",
    what: "After an unusually big day, trade at the next open and leave at the close, either for a reversal or for more of the same.",
    idea: "Shares often bounce after a sharp fall, as forced sellers finish.",
    params: [
      choice("mode", "Bet", [["reverse", "It reverses"], ["follow", "It continues"]], "reverse"),
      range("min", "Size of yesterday's move", 0, 2, 0.1, 0.7, "× daily range", "Skip smaller moves", [0, 0.2, 0.4, 0.6, 0.8, 1, 1.25, 1.5, 2]),
      range("stop", "Stop loss", 0, 2, 0.25, 0, "× daily range", "0 = no stop", [0, 0.25, 0.5, 0.75, 1, 1.5, 2]),
    ],
    sweep: ["min", "stop"],
    plan(day, past, p) {
      return (i) => {
        if (i !== -1) return [];
        const z = day.prevMove / day.atr;
        if (!z || Math.abs(z) < p.min) return [];
        const side = (p.mode === "reverse" ? -1 : 1) * Math.sign(z), o = day.o[0];
        return [{ enter: side, stop: p.stop ? o * (1 - side * p.stop * day.atr) : null, why: `Yesterday ${z > 0 ? "rose" : "fell"} ${Math.abs(z).toFixed(1)} of a normal day's range` }];
      };
    },
  },
];
export const ruleById = (id) => RULES.find((r) => r.id === id);
export const defaults = (rule) => Object.fromEntries(rule.params.map((p) => [p.id, p.def]));
