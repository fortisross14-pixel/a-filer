// Downloads daily closes for every company that was in the S&P 500 since 2008 and packs them into public/data/invest.
import { writeFile, readFile, mkdir } from "node:fs/promises";
import { get, pool, sleep } from "./net.mjs";
import { parseCSV, ymd } from "./parse.mjs";
import { cleanCloses, pack } from "./prices.mjs";

const here = new URL("..", import.meta.url), out = new URL("public/data/invest/", here), FROM = 20071201, BEFORE = 260;
const { members } = JSON.parse(await readFile(new URL("sp500.json", here)));
const now = new Date(), minutes = now.getUTCHours() * 60 + now.getUTCMinutes(), lastDay = minutes < 1275 ? ymd(new Date(now - 864e5)) : ymd(now);
const load = async (id) => cleanCloses((await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(id)}?period1=${Date.UTC(2006, 6, 1) / 1000}&period2=${Math.floor(now / 1000) + 86400}&interval=1d&events=div%2Csplit`, "json")).chart.result[0], lastDay, ymd);

const spy = await load("SPY"), dates = [...spy.keys()], live = members.filter((m) => m[3]), done = new Map(), failed = [];
await pool(live, 6, async ([id]) => { try { done.set(id, await load(id)); } catch (e) { failed.push(`${id} (${e.message})`); } await sleep(150); });
if (failed.length) console.warn("Missing:", failed.join(", "));
if (done.size < live.length * 0.95) throw new Error("Too many companies missing");

const start = Math.max(0, dates.findIndex((d) => d >= FROM) - BEFORE), cal = dates.slice(start), codes = [], stocks = [];
const add = (series, from, to) => { const p = pack(cal, series, from, to), at = codes.length; for (const c of p.codes) codes.push(c); 
  let i = p.first + p.codes.length - 1; while (i > p.first && !series.close.has(cal[i])) i--;
  return [at, p.first, p.codes.length, +(series.close.get(cal[i]) ?? 0).toPrecision(7)]; };
const market = add(spy, 0, cal.length - 1);
for (const [id, name, sector, , spans] of live) {
  if (!done.has(id)) continue;
  // From a year before it joined until a month after it left; the engine looks no further.
  const a = spans[0][0], b = spans.at(-1)[1], from = a ? Math.max(0, cal.findIndex((d) => d >= a) - BEFORE) : 0;
  const left = b ? cal.findIndex((d) => d >= b) : -1, to = left < 0 ? cal.length - 1 : Math.min(cal.length - 1, left + 25);
  const [at, first, n, px] = add(done.get(id), from, to);
  if (n > BEFORE) stocks.push({ id, name, sector, spans, at, first, n, px });
}
const cash = JSON.parse(await readFile(new URL("public/data/assets.json", here))), rf = new Map(cash.dates.map((d, i) => [d, cash.rf[i]]));
// Some accounts charge in euros. The exchange rate only scales those fees, so an old one will do if the source is down.
let eurusd = 1.07;
try { const r = parseCSV(await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=DEXUSEU&cosd=${now.getUTCFullYear() - 1}-06-01`)).map((x) => +Object.values(x)[1]).filter((x) => x > 0.5 && x < 2); if (r.length) eurusd = r.at(-1); } catch (e) { console.warn(`Euro rate: ${e.message}`); }
await mkdir(out, { recursive: true });
await writeFile(new URL("ml.json", out), await readFile(new URL("ml-picks.json", here)));
await writeFile(new URL("prices.bin", out), Buffer.from(Int16Array.from(codes).buffer));
await writeFile(new URL("index.json", out), JSON.stringify({ asOf: cal.at(-1), eurusd, dates: cal, rf: cal.map((d) => rf.get(d) ?? 0), market, stocks, spans: members.map((m) => m[4]) }));
console.log(`invest: ${stocks.length} companies, ${cal.length} days, ${cal[0]} to ${cal.at(-1)}, ${(codes.length * 2 / 1e6).toFixed(1)} MB`);
