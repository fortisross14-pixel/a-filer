import { inflateRawSync } from "node:zlib";

export const ymd = (d) => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();

export function parseCSV(text) {
  const [head, ...rows] = text.trim().split(/\r?\n/).map((l) => l.split(","));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
}

/** First file inside a zip archive, read through its central directory. */
export function unzipFirst(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const c = buf.readUInt32LE(end + 16), method = buf.readUInt16LE(c + 10), size = buf.readUInt32LE(c + 20), at = buf.readUInt32LE(c + 42);
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), body = buf.subarray(start, start + size);
  return method === 0 ? body : inflateRawSync(body);
}

/** First daily table in a Ken French CSV: { cols, rows: Map(yyyymmdd -> numbers in percent) }. */
export function parseFrench(text) {
  const lines = text.split(/\r?\n/), rows = new Map();
  const first = lines.findIndex((l) => /^\s*\d{8}\s*,/.test(l));
  if (first < 1) throw new Error("no daily table found");
  const cols = lines[first - 1].split(",").slice(1).map((s) => s.trim());
  for (let i = first; /^\s*\d{8}\s*,/.test(lines[i] ?? ""); i++) {
    const [d, ...v] = lines[i].split(",").map(Number);
    if (v.every((x) => x > -99)) rows.set(d, v);
  }
  return { cols, rows };
}

/** Prices -> returns in units of 1e-5, aligned to dates[1..]. null before listing; a gap counts as 0. */
export function toReturns(dates, px) {
  let prev = px.get(dates[0]) ?? null;
  return dates.slice(1).map((d) => {
    const p = px.get(d);
    if (p == null) return prev == null ? null : 0;
    const r = prev == null ? null : Math.round((p / prev - 1) * 1e5);
    prev = p;
    return r;
  });
}

/**
 * Yahoo chart -> { d, m, o, h, l, c, v }, exchange-local, regular hours, finished sessions only.
 * size 0 = daily, adjusted for dividends so that overnight moves are real.
 */
export function toBars(r, size, crypto, now = Date.now() / 1000) {
  const q = r.indicators.quote[0], adj = r.indicators.adjclose?.[0].adjclose, tz = r.meta.exchangeTimezoneName ?? "America/New_York";
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: crypto ? "UTC" : tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const local = (s) => { const [, y, mo, d, h, mi] = fmt.format(new Date(s * 1000)).match(/(\d+)-(\d+)-(\d+)\D+(\d+):(\d+)/).map(Number); return [y * 1e4 + mo * 100 + d, h * 60 + mi]; };
  const [today, clock] = local(now), closing = crypto ? 1440 : 960, b = { d: [], m: [], o: [], h: [], l: [], c: [], v: [] };
  const p = (x) => +x.toPrecision(7);
  r.timestamp.forEach((s, i) => {
    let [o, h, l, c] = [q.open[i], q.high[i], q.low[i], q.close[i]];
    if (![o, h, l, c].every((x) => x > 0)) return;
    const [d, m] = local(s), v = q.volume[i] ?? 0;
    if (d > today || (d === today && clock < closing + 5)) return; // session still open
    if (b.d.length && (d < b.d.at(-1) || (d === b.d.at(-1) && (!size || m <= b.m.at(-1))))) return; // repeats
    if (size && !crypto && (m < 570 || m >= 960 || (m - 570) % size || (m >= 780 && !v && m % 60 === 0))) return; // extended hours and the closing stamp
    const k = !size && adj?.[i] > 0 ? adj[i] / c : 1;
    h = Math.max(h, o, c); l = Math.min(l, o, c);
    b.d.push(d); b.m.push(size ? m : 0); b.o.push(p(o * k)); b.h.push(p(h * k)); b.l.push(p(l * k)); b.c.push(p(c * k)); b.v.push(Math.round(v));
  });
  if (!size) { delete b.m; delete b.v; return b; }
  // Drop stray prints after an early 1 pm close, and days with most bars missing.
  const last = new Map(), count = new Map();
  b.d.forEach((d, i) => { last.set(d, b.m[i]); count.set(d, (count.get(d) ?? 0) + 1); });
  const full = Math.max(...count.values());
  const keep = b.d.map((d, i) => count.get(d) >= full * 0.4 && !(!crypto && last.get(d) >= 780 && last.get(d) < 800 && b.m[i] >= 780));
  return Object.fromEntries(Object.entries(b).map(([k, a]) => [k, a.filter((_, i) => keep[i])]));
}

/** Binance kline CSV -> bars in UTC. Times were milliseconds until 2025 and microseconds since. */
export function fromBinance(csv) {
  const b = { d: [], m: [], o: [], h: [], l: [], c: [] };
  for (const line of csv.split("\n")) {
    const [t, o, h, l, c] = line.split(",").map(Number);
    if (!(t > 0) || ![o, h, l, c].every((x) => x > 0)) continue;
    const x = new Date(t > 1e14 ? t / 1000 : t);
    b.d.push(ymd(x)); b.m.push(x.getUTCHours() * 60 + x.getUTCMinutes()); b.o.push(o); b.h.push(h); b.l.push(l); b.c.push(c);
  }
  return b;
}
/** Months in order, then whatever days the tail has beyond them. Days missing most bars are dropped. */
export function joinBars(parts, tail) {
  const out = { d: [], m: [], o: [], h: [], l: [], c: [] };
  for (const p of parts) for (const k of Object.keys(out)) for (const x of p[k]) out[k].push(x);
  const end = out.d.at(-1) ?? 0, n = new Map();
  tail.d.forEach((d, i) => { if (d > end) for (const k of Object.keys(out)) out[k].push(tail[k][i]); });
  for (const d of out.d) n.set(d, (n.get(d) ?? 0) + 1);
  const keep = out.d.map((d) => n.get(d) >= 12);
  return Object.fromEntries(Object.entries(out).map(([k, a]) => [k, a.filter((_, i) => keep[i])]));
}
/**
 * Trims misreported trades: a wick that sticks out more than six typical bars beyond its own body and both
 * neighbours. Other funds show no move at those moments. Not for crypto, where such spikes can be real.
 */
export function trimSpikes(b) {
  const h = [...b.h], l = [...b.l];
  for (let s = 0; s < b.d.length; ) {
    let e = s; while (e < b.d.length && b.d[e] === b.d[s]) e++;
    const size = Array.from({ length: e - s }, (_, k) => b.h[s + k] - b.l[s + k]).sort((x, y) => x - y)[(e - s) >> 1];
    for (let i = s + 1; i < e - 1; i++) {
      const top = Math.max(b.o[i], b.c[i], b.h[i - 1], b.h[i + 1]), low = Math.min(b.o[i], b.c[i], b.l[i - 1], b.l[i + 1]);
      if (b.h[i] - top > 6 * size) h[i] = top;
      if (low - b.l[i] > 6 * size) l[i] = low;
    }
    s = e;
  }
  return { ...b, h, l };
}
