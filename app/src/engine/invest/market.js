// Turns the packed price file into a market you can stand in on any past day.
const GAP = -32768, YEAR = 252;
export const LOOKBACK = YEAR + 1;

function unpack(codes, at, n) {
  const p = new Float64Array(n); let v = 0;
  for (let i = 0; i < n; i++) { const c = codes[at + i]; if (c === GAP) p[i] = NaN; else { v += c; p[i] = v / 1e4; } }
  return p;
}
/** index: index.json, codes: Int16Array of prices.bin, ml: ranked machine-learning picks per month. Prices are logs, so differences are growth. */
export function openMarket(index, codes, ml = null) {
  const { dates } = index, spy = unpack(codes, index.market[0], index.market[2]);
  const stocks = index.stocks.map((s) => ({ id: s.id, name: s.name, sector: s.sector, spans: s.spans, first: s.first, px: s.px, p: unpack(codes, s.at, s.n) }));
  const cash = new Float64Array(dates.length + 1); // running total of daily T-bill returns
  index.rf.forEach((r, i) => (cash[i + 1] = cash[i] + r * 1e-7));
  return { dates, spy, spyPx: index.market[3], eurusd: index.eurusd, stocks, cash, spans: index.spans, ml, cache: new Map() };
}
const inIndex = (spans, d) => spans.some(([a, b]) => a <= d && (b === 0 || b > d));
export const price = (s, i) => (i < s.first || i >= s.first + s.p.length ? NaN : s.p[i - s.first]);

export const monthOf = (d) => Math.floor(d / 100);
const nextMonth = (m) => (m % 100 === 12 ? m + 89 : m + 1);
/** Last trading day on or before a date. */
export function dayIndex(dates, d) {
  let lo = -1, hi = dates.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (dates[m] <= d) lo = m; else hi = m; }
  return lo;
}
const isMonthEnd = (dates, t) => t + 1 < dates.length && monthOf(dates[t]) !== monthOf(dates[t + 1]);
/** One month on: from a month's last trading day to the next month's last, otherwise to the same day of the next month. */
export function endOf(dates, t) {
  const m = nextMonth(monthOf(dates[t]));
  return dayIndex(dates, m * 100 + (isMonthEnd(dates, t) ? 31 : dates[t] % 100));
}
/** Buying days for whole calendar months: the last trading day of the month before. */
export function monthStarts(dates, from = 200801) {
  const out = [];
  for (let t = LOOKBACK + 1; t < dates.length - 1; t++) if (isMonthEnd(dates, t) && monthOf(dates[t + 1]) >= from) out.push({ t, month: monthOf(dates[t + 1]) });
  return out;
}

const signed = (v) => `${v < 0 ? "−" : "+"}${Math.abs(v * 100).toFixed(0)}%`;
const grown = (x) => signed(Math.expm1(x));
/** What the model can look at. value() gets log prices and the day it knows up to. High ranks are bought when the weight is positive. */
export const SIGNALS = [
  { id: "year", name: "Winners of the past year", help: "Up most over 12 months, leaving out the last one", value: (p, e) => p[e - 21] - p[e - YEAR], say: (v) => `${grown(v)} in the past year` },
  { id: "quarter", name: "Winners of the past quarter", help: "Up most over 3 months", value: (p, e) => p[e] - p[e - 63], say: (v) => `${grown(v)} in 3 months` },
  { id: "month", name: "Last month's losers", help: "Fell most over the last month", value: (p, e) => p[e - 21] - p[e], say: (v) => `${grown(-v)} last month` },
  { id: "week", name: "Last week's losers", help: "Fell most over the last 5 days", value: (p, e) => p[e - 5] - p[e], say: (v) => `${grown(-v)} last week` },
  { id: "calm", name: "Calm shares", help: "Smallest daily swings over 6 months", value: (p, e) => -swing(p, e), say: (v) => `swings ${(-v * 100).toFixed(1)}% a day` },
];
function swing(p, e) {
  let a = 0, b = 0;
  for (let i = e - 125; i <= e; i++) { const r = p[i] - p[i - 1]; a += r; b += r * r; }
  return Math.sqrt(Math.max(0, b / 126 - (a / 126) ** 2));
}

/** Percentile ranks from -0.5 to +0.5, ties sharing the middle. */
export function ranks(v) {
  const n = v.length, order = Array.from(v, (_, i) => i).sort((a, b) => v[a] - v[b]), out = new Float64Array(n);
  for (let i = 0; i < n; ) { let j = i; while (j + 1 < n && v[order[j + 1]] === v[order[i]]) j++; for (let k = i; k <= j; k++) out[order[k]] = n > 1 ? (i + j) / 2 / (n - 1) - 0.5 : 0; i = j + 1; }
  return out;
}

/** Everything known on the evening before buying day t: who is in the index, and each signal's ranking. */
export function snapshot(mk, t) {
  if (mk.cache.has(t)) return mk.cache.get(t);
  const { dates, stocks, spy } = mk, e = t - 1, end = endOf(dates, t), list = [];
  for (const s of stocks) {
    const k = e - s.first;
    if (k < YEAR || k + 1 >= s.p.length || !inIndex(s.spans, dates[e]) || !Number.isFinite(s.p[k + 1])) continue;
    let whole = true;
    for (let i = k - YEAR; i <= k; i++) if (!Number.isFinite(s.p[i])) { whole = false; break; }
    if (whole) list.push(s);
  }
  const raw = SIGNALS.map((g) => Float64Array.from(list, (s) => g.value(s.p, e - s.first))), rank = raw.map(ranks);
  const move = (p, i) => Math.expm1((Number.isFinite(p(i)) ? p(i) : lastKnown(p, i, t)) - p(t));
  const got = Float64Array.from(list, (s) => move((i) => price(s, i), end));
  let sum = 0; for (let i = e - 199; i <= e; i++) sum += Math.exp(spy[i]);
  const month = isMonthEnd(dates, t) ? monthOf(dates[t + 1]) : null, spot = new Map(list.map((s, i) => [s.id, i]));
  const ranked = (kind) => (mk.ml?.[kind][month] ?? []).map((j) => spot.get(mk.ml.ids[j])).filter((i) => i != null);
  const snap = { t, e, month, ml: ranked("ml"), net: ranked("net"), end, list, raw, rank, got, members: mk.spans.filter((sp) => inIndex(sp, dates[e])).length, spy: Math.expm1(spy[end] - spy[t]), avg: list.length ? got.reduce((a, b) => a + b, 0) / list.length : 0, up: Math.exp(spy[e]) >= sum / 200, cash: mk.cash[end + 1] - mk.cash[t + 1] };
  mk.cache.set(t, snap);
  return snap;
}
/** The same view for the session after the newest prices: what is known tonight, with no outcome yet. */
export function upcoming(mk) {
  const { dates, stocks, spy } = mk, t = dates.length, e = t - 1, list = [];
  for (const s of stocks) {
    const k = e - s.first; if (k < YEAR || k >= s.p.length || !inIndex(s.spans, dates[e])) continue;
    let whole = true; for (let i = k - YEAR; i <= k; i++) if (!Number.isFinite(s.p[i])) { whole = false; break; }
    if (whole) list.push(s);
  }
  const raw = SIGNALS.map((g) => Float64Array.from(list, (s) => g.value(s.p, e - s.first))); let sum = 0; for (let i = e - 199; i <= e; i++) sum += Math.exp(spy[i]);
  return { t, e, list, raw, rank: raw.map(ranks), up: Math.exp(spy[e]) >= sum / 200 };
}
function lastKnown(p, i, t) { while (i > t && !Number.isFinite(p(i))) i--; return p(i); }
