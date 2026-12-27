// Compact storage for ~600 daily price series: whole steps of 0.01% in log price, two bytes a day.
export const GAP = -32768;

/** Dividend-adjusted closes. Yahoo counts some spin-offs twice, which shows as a leap the plain close never made. */
export function cleanCloses(r, lastDay, ymd) {
  const c = r.indicators.quote[0].close, a = r.indicators.adjclose[0].adjclose, off = r.meta.gmtoffset ?? 0, d = [], p = [], plain = [];
  let pc, pa, v = 0;
  r.timestamp.forEach((s, i) => {
    const day = ymd(new Date((s + off) * 1000));
    if (!(c[i] > 0 && a[i] > 0) || day > lastDay || day <= (d.at(-1) ?? 0)) return;
    if (pc) { const plain = c[i] / pc - 1, adj = a[i] / pa - 1; v += Math.log1p(adj - plain > 0.08 && plain > -0.02 ? plain : adj); }
    pc = c[i]; pa = a[i]; d.push(day); p.push(v); plain.push([day, c[i]]);
  });
  const out = new Map(d.map((x, i) => [x, p[i]]));
  out.close = new Map(plain); // what a share actually cost each day
  return out;
}
/** Log prices on the shared calendar -> { first, codes }. Short gaps carry the last price, long ones stay empty. */
export function pack(dates, series, from, to) {
  const codes = []; let first = -1, prev = 0, last = null, gap = 0;
  for (let i = from; i <= to; i++) {
    let v = series.get(dates[i]);
    if (v == null) { gap++; v = last != null && gap <= 5 ? last : null; } else { gap = 0; last = v; }
    if (first < 0) { if (v == null) continue; first = i; prev = Math.round(v * 1e4); codes.push(0); continue; }
    if (v == null) { codes.push(GAP); continue; }
    const q = Math.round(v * 1e4), step = Math.max(-32767, Math.min(32767, q - prev));
    codes.push(step); prev += step;
  }
  while (codes.at(-1) === GAP) codes.pop();
  return { first, codes };
}
