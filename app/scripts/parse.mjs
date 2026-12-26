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
