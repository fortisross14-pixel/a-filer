import { openMarket } from "../engine/invest/market.js";

let market;
/** Shared by the page and its worker; each keeps its own copy. */
export function loadMarket(base) {
  market ??= Promise.all([["index.json", "json"], ["prices.bin", "arrayBuffer"], ["ml.json", "json"]].map(async ([f, as]) => {
    const r = await fetch(`${base}${f}`);
    if (!r.ok) throw new Error("Company prices are missing.");
    return r[as]();
  })).then(([index, bytes, ml]) => openMarket(index, new Int16Array(bytes), ml)).catch((e) => { market = null; throw e; });
  return market;
}
