// Downloads market history into public/data. Run: npm run data
// Exits non-zero, leaving existing files alone, if anything essential is missing.
import { writeFile, readFile, mkdir } from "node:fs/promises";
import { parseCSV, parseFrench, unzipFirst, toReturns, ymd } from "./parse.mjs";

const here = new URL("..", import.meta.url);
const universe = JSON.parse(await readFile(new URL("universe.json", here)));
const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) market-research" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, as = "text") {
  let err;
  for (let i = 0; i < 4; i++) {
    if (i) await sleep(1500 * 2 ** i);
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) });
      if (res.ok) return as === "buffer" ? Buffer.from(await res.arrayBuffer()) : res[as]();
      err = new Error(`HTTP ${res.status}`);
      if (res.status === 404 || res.status === 403) break;
    } catch (e) { err = e.cause ?? e; }
  }
  throw new Error(`${new URL(url).host}: ${err.message}`);
}

// US closes settle by 21:15 UTC all year; before that, today's bar is unfinished.
const now = new Date();
const today = ymd(now);
const unfinished = (d) => d > today || (d === today && now.getUTCHours() * 60 + now.getUTCMinutes() < 1275);

async function yahoo(id) {
  const p1 = Date.parse(universe.from) / 1000, p2 = Math.floor(Date.now() / 1000) + 86400;
  const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(id)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplit`, "json");
  const r = j.chart.result[0], px = r.indicators.adjclose[0].adjclose, off = r.meta.gmtoffset ?? 0;
  return new Map(r.timestamp.map((s, i) => [ymd(new Date((s + off) * 1000)), px[i]]).filter(([d, p]) => p > 0 && !unfinished(d)));
}
async function stooq(id) {
  const rows = parseCSV(await get(`https://stooq.com/q/d/l/?s=${id.toLowerCase()}.us&i=d`));
  const from = +universe.from.replaceAll("-", "");
  return new Map(rows.map((r) => [+r.Date.replaceAll("-", ""), +r.Close]).filter(([d, p]) => d >= from && p > 0 && !unfinished(d)));
}

async function assets() {
  const prices = new Map(), failed = [];
  const queue = universe.assets.map((a) => a[0]);
  const worker = async () => { for (let id; (id = queue.shift()); ) await one(id); };
  const one = async (id) => {
    try {
      const p = await yahoo(id);
      if (p.size < 300) throw new Error("too little history");
      prices.set(id, p);
    } catch (e) {
      // Stooq closes leave out dividends, so it only stands in for single stocks.
      const kind = universe.assets.find((a) => a[0] === id)[2];
      try {
        if (kind !== "stock") throw e;
        const p = await stooq(id);
        if (p.size < 300) throw e;
        prices.set(id, p);
        console.warn(`${id}: using Stooq (${e.message})`);
      } catch { failed.push(`${id} (${e.message})`); }
    }
    await sleep(250);
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (failed.length) console.warn("Missing:", failed.join(", "));
  const mustHave = universe.assets.filter((a) => a[2] !== "stock").map((a) => a[0]).filter((id) => !prices.has(id));
  if (mustHave.length) throw new Error(`No prices for ${mustHave.join(", ")}`);

  const dates = [...prices.get(universe.market).keys()].sort((a, b) => a - b);
  const bills = parseCSV(await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS3MO&cosd=${universe.from}`));
  const rate = new Map(bills.map((r) => { const [d, v] = Object.values(r); return [+d.replaceAll("-", ""), parseFloat(v)]; }));
  const known = [...rate].filter(([, v]) => Number.isFinite(v)).sort((a, b) => a[0] - b[0]);
  if (known.length < 1000) throw new Error("No T-bill rates");
  let k = 0;
  const rf = dates.slice(1).map((d) => {
    while (k + 1 < known.length && known[k + 1][0] <= d) k++;
    return +((known[k][1] / 100 / 252) * 1e7).toFixed(0);
  });
  return {
    asOf: dates.at(-1), dates: dates.slice(1), rf, // rf in units of 1e-7, returns in 1e-5
    assets: universe.assets.filter((a) => prices.has(a[0])).map(([id, name, kind, group]) => ({ id, name, kind, group, r: toReturns(dates, prices.get(id)) })),
  };
}

async function industries() {
  const base = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/";
  const load = async (f) => parseFrench(unzipFirst(await get(base + f, "buffer")).toString("latin1"));
  const ind = await load("12_Industry_Portfolios_daily_CSV.zip");
  const fac = await load("F-F_Research_Data_5_Factors_2x3_daily_CSV.zip");
  const mom = await load("F-F_Momentum_Factor_daily_CSV.zip");
  const dates = [...fac.rows.keys()].filter((d) => ind.rows.has(d) && mom.rows.has(d));
  const names = { NoDur: "Food, clothing, tobacco", Durbl: "Cars, appliances", Manuf: "Manufacturing", Enrgy: "Energy", Chems: "Chemicals", BusEq: "Tech and electronics", Telcm: "Telecom and TV", Utils: "Utilities", Shops: "Shops", Hlth: "Health care", Money: "Finance", Other: "Everything else" };
  const col = (t, name) => {
    const i = t.cols.findIndex((c) => c.trim().toLowerCase() === name.toLowerCase());
    if (i < 0) throw new Error(`Ken French file changed: no column ${name}`);
    return dates.map((d) => Math.round(t.rows.get(d)[i] * 1000)); // percent -> 1e-5
  };
  if (dates.length < 10000) throw new Error("Ken French history is too short");
  return {
    asOf: dates.at(-1), dates, mktrf: col(fac, "Mkt-RF"), rf: dates.map((d) => Math.round(fac.rows.get(d)[fac.cols.indexOf("RF")] * 1e5)), // 1e-7
    factors: ["SMB", "HML", "RMW", "CMA"].map((n) => ({ id: n, r: col(fac, n) })).concat({ id: "Mom", r: col(mom, "Mom") }),
    assets: Object.entries(names).map(([id, name]) => ({ id, name, r: col(ind, id) })),
  };
}

const [a, ind] = await Promise.all([assets(), industries()]);
const out = { assets: a, industries: ind };
await mkdir(new URL("public/data/", here), { recursive: true });
for (const [name, d] of Object.entries(out)) {
  await writeFile(new URL(`public/data/${name}.json`, here), JSON.stringify(d));
  console.log(`${name}: ${d.assets.length} series, ${d.dates.length} days, ${d.dates[0]} to ${d.asOf}`);
}
