/**
 * Turns raw bars into trading sessions, each carrying what a trader knew BEFORE that day's open.
 *
 * bars:  { d: [yyyymmdd], m: [minute of the day a bar starts], o, h, l, c, v }  (one entry per bar)
 * size:  minutes per bar; 0 means one bar per day
 * daily: bars of one per day, used for the volatility and trend known before each session
 */
export function buildSessions(bars, size, daily, { crypto = false } = {}) {
  const known = context(daily), out = [];
  let prev = null;
  for (let i = 0; i < bars.d.length; ) {
    let j = i;
    while (j < bars.d.length && bars.d[j] === bars.d[i]) j++;
    const cut = (k) => bars[k].slice(i, j);
    const s = { date: bars.d[i], size, t: size ? cut("m") : [0], o: cut("o"), h: cut("h"), l: cut("l"), c: cut("c") };
    s.n = s.o.length;
    s.open = s.t[0];
    s.end = size ? Math.min(s.t[s.n - 1] + size, crypto ? 1440 : 960) : 1;
    if (size === 60 && !crypto && s.end === 750) s.end = 780; // Yahoo folds the last half hour of a 1 pm close into the bar before
    // the closing time is on the exchange's calendar in advance
    s.high = Math.max(...s.h); s.low = Math.min(...s.l); s.close = s.c[s.n - 1];
    const v = crypto || !bars.v ? s.c.map(() => 1) : cut("v");
    addVwap(s, v);
    const k = known.get(s.date);
    if (prev && k) {
      s.prevClose = prev.close; s.prevOpen = prev.o[0]; s.prevHigh = prev.high; s.prevLow = prev.low;
      s.atr = k.atr; s.above = k.above; s.prevMove = k.prevMove; s.wild = k.wild;
      out.push(s);
    }
    prev = s;
    i = j;
  }
  out.forEach((s, i) => (s.index = i));
  return out;
}

/** Collapse intraday bars into one per day. */
export function toDaily(b) {
  const o = { d: [], o: [], h: [], l: [], c: [] };
  b.d.forEach((d, i) => {
    const k = o.d.length - 1;
    if (o.d[k] !== d) { o.d.push(d); o.o.push(b.o[i]); o.h.push(b.h[i]); o.l.push(b.l[i]); o.c.push(b.c[i]); return; }
    if (b.h[i] > o.h[k]) o.h[k] = b.h[i];
    if (b.l[i] < o.l[k]) o.l[k] = b.l[i];
    o.c[k] = b.c[i];
  });
  return o;
}

/** Per date: typical daily range, trend and last move, all measured up to the previous close. */
function context(daily) {
  const { d, h, l, c } = daily, map = new Map(), tr = [], atrs = [];
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    if (i >= 15) {
      let a = 0;
      for (let k = i - 14; k < i; k++) a += tr[k];
      // wild: ranges are wider than in at least half of the past year
      const year = atrs.slice(-252), calmer = year.filter((x) => x < a / 14).length;
      atrs.push(a / 14);
      map.set(d[i], { atr: a / 14, wild: year.length < 60 ? null : calmer > year.length / 2, above: i >= 200 ? c[i - 1] > sum / 200 : null, prevMove: c[i - 1] / c[i - 2] - 1 });
    }
    tr.push(i ? (Math.max(h[i], c[i - 1]) - Math.min(l[i], c[i - 1])) / c[i - 1] : 0);
    sum += c[i] - (i >= 200 ? c[i - 200] : 0);
  }
  return map;
}

/** Average price paid so far today and how far prices have spread around it. */
function addVwap(s, v) {
  let V = 0, PV = 0, PPV = 0;
  s.vwap = []; s.spread = [];
  for (let i = 0; i < s.n; i++) {
    const p = (s.h[i] + s.l[i] + s.c[i]) / 3, w = Math.max(v[i] || 0, 1e-9);
    V += w; PV += w * p; PPV += w * p * p;
    s.vwap.push(PV / V);
    s.spread.push(Math.sqrt(Math.max(0, PPV / V - (PV / V) ** 2)));
  }
}
