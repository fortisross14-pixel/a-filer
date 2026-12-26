// Files hold integers to stay small: returns in units of 0.001%, cash in 0.00001%.
const unpack = (r, k = 1e-5) => r.map((x) => (x == null ? null : x * k));

async function load(name) {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error(`Market data is missing (${name}.json).`);
  return res.json();
}

export async function loadAll() {
  const [a, f] = await Promise.all([load("assets"), load("industries")]);
  const assets = a.assets.map((x) => ({ ...x, r: unpack(x.r) }));
  const market = assets.find((x) => x.kind === "market"), rf = unpack(a.rf, 1e-7);
  const etf = { asOf: a.asOf, dates: a.dates, mkt: market.r, rf, assets, market };
  const kinds = (...k) => assets.filter((x) => k.includes(x.kind));

  const irf = unpack(f.rf, 1e-7), imkt = f.mktrf.map((x, i) => x * 1e-5 + irf[i]);
  const long = {
    asOf: f.asOf, dates: f.dates, mkt: imkt, rf: irf, assets: f.assets.map((x) => ({ ...x, r: unpack(x.r) })),
    factors: { dates: f.dates, names: f.factors.map((x) => x.id), series: f.factors.map((x) => unpack(x.r)) },
  };
  return {
    etf, kinds,
    labs: [
      { id: "long", name: `US industries since ${Math.floor(f.dates[0] / 1e4)}`, data: long },
      { id: "sectors", name: "Sector ETFs", data: { ...etf, assets: kinds("sector") } },
      { id: "multi", name: "Sectors, bonds, gold, foreign", data: { ...etf, assets: kinds("sector", "diversifier") } },
    ],
  };
}
