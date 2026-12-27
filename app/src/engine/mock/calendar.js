// When New York trades. Holidays are listed through 2027; after that only weekends are known here.
const CLOSED = new Set([20261225, 20270101, 20270118, 20270215, 20270326, 20270531, 20270618, 20270705, 20270906, 20271125, 20271224]);
const parts = (d) => new Date(Date.UTC(Math.floor(d / 1e4), (Math.floor(d / 100) % 100) - 1, d % 100));
const ymd = (x) => x.getUTCFullYear() * 1e4 + (x.getUTCMonth() + 1) * 100 + x.getUTCDate();
export const trades = (d) => parts(d).getUTCDay() % 6 !== 0 && !CLOSED.has(d);
/** First trading day on or after a date. */
export function onOrAfter(d) { const x = parts(d); while (!trades(ymd(x))) x.setUTCDate(x.getUTCDate() + 1); return ymd(x); }
export function dayAfter(d) { const x = parts(d); x.setUTCDate(x.getUTCDate() + 1); return onOrAfter(ymd(x)); }
/** The first session that opens after this moment. A session already under way doesn't count: its prices could be known. */
export function nextSession(now = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [, y, m, d, h, mi] = f.format(now).match(/(\d+)-(\d+)-(\d+)\D+(\d+):(\d+)/).map(Number), today = y * 1e4 + m * 100 + d;
  return trades(today) && h * 60 + mi < 570 ? today : dayAfter(today);
}
/** The same day some months later, or that month's last day. */
export function addMonths(d, n) {
  const m = Math.floor(d / 1e4) * 12 + (Math.floor(d / 100) % 100) - 1 + n, y = Math.floor(m / 12), mo = (m % 12) + 1;
  return y * 1e4 + mo * 100 + Math.min(d % 100, new Date(Date.UTC(y, mo, 0)).getUTCDate());
}
