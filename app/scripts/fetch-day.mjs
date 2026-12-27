// Downloads daily, hourly and 5-minute bars into public/data/day, one file per symbol.
import { writeFile, readFile, mkdir } from "node:fs/promises";
import { get, pool, sleep } from "./net.mjs";
import { toBars, trimSpikes, unzipFirst, fromBinance, joinBars } from "./parse.mjs";

const here = new URL("..", import.meta.url);
const universe = JSON.parse(await readFile(new URL("day-universe.json", here)));
const out = new URL("public/data/day/", here);
await mkdir(out, { recursive: true });

const chart = async (id, q) => (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(id)}?${q}`, "json")).chart.result[0];
/** Hourly bars since 2017: finished months from Binance's archive, the rest from Yahoo. */
async function longHistory(id, tail) {
  const pair = id.replace("-USD", "USDT"), months = [], parts = [];
  for (let t = new Date(Date.UTC(2017, 7, 1)); t < new Date(new Date().setUTCDate(1)); t.setUTCMonth(t.getUTCMonth() + 1)) months.push(t.toISOString().slice(0, 7));
  await pool(months.map((m, i) => [m, i]), 6, async ([m, i]) => {
    try { parts[i] = fromBinance(unzipFirst(await get(`https://data.binance.vision/data/spot/monthly/klines/${pair}/1h/${pair}-1h-${m}.zip`, "buffer")).toString()); }
    catch (e) { if (i < months.length - 2) throw e; } // the newest month appears a few days late
  });
  return joinBars(parts.filter(Boolean), tail);
}
const now = Math.floor(Date.now() / 1000), done = [], failed = [];

await pool(universe.symbols, 3, async ([id, name, kind, cost]) => {
  try {
    const crypto = kind === "crypto";
    const daily = toBars(await chart(id, `period1=${Date.parse(universe.from) / 1000}&period2=${now + 86400}&interval=1d&events=div%2Csplit`), 0, crypto, now);
    const clean = crypto ? (b) => b : trimSpikes;
    const hour = clean(toBars(await chart(id, "range=730d&interval=60m"), 60, crypto, now));
    const five = clean(toBars(await chart(id, "range=60d&interval=5m"), 5, crypto, now));
    for (const [sym, date, high, low] of universe.fixes) {
      const i = sym === id ? daily.d.indexOf(date) : -1;
      if (i >= 0) { daily.h[i] = high; daily.l[i] = low; } // only for days with no later dividends or splits
    }
    if (daily.d.length < 1000 || new Set(hour.d).size < 300 || new Set(five.d).size < 30) throw new Error("too little history");
    await writeFile(new URL(`${id}.json`, out), JSON.stringify({ id, daily, hour, five }));
    let long = false;
    if (crypto) {
      try { await writeFile(new URL(`${id}-long.json`, out), JSON.stringify({ long: await longHistory(id, hour) })); long = true; }
      catch (e) { console.warn(`${id}: no long history (${e.message})`); }
    }
    done.push({ id, name, kind, cost, long, asOf: five.d.at(-1) });
  } catch (e) { failed.push(`${id} (${e.message})`); }
  await sleep(300);
});
if (failed.length) console.warn("Missing:", failed.join(", "));
if (done.length < universe.symbols.length * 0.7 || !done.some((d) => d.id === "SPY")) throw new Error("Too many symbols missing");
const order = universe.symbols.map((s) => s[0]);
await writeFile(new URL("index.json", out), JSON.stringify(done.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))));
console.log(`day: ${done.length} symbols, to ${done[0].asOf}`);
