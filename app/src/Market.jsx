import React, { useMemo, useState } from "react";
import { summarise, corrMatrix, clusterOrder, avgCorrelation } from "./engine/market.js";
import { windowOf } from "./engine/portfolio.js";
import { Tiles, Pick, LineChart, SortTable, Heatmap } from "./ui.jsx";
import { pct, num, mon } from "./format.js";

export const PERIODS = [["252", "1 year"], ["756", "3 years"], ["1260", "5 years"], ["2520", "10 years"]];
const COLS = [
  { key: "id", label: "Asset", get: (r) => r.asset.id, show: (r) => <><b>{r.asset.id}</b> <span className="dim">{r.asset.name}{r.full ? "" : " *"}</span></> },
  { key: "beta", label: "Beta", title: "How much it moves when the market moves 1%", get: (r) => r.beta, show: (r) => num(r.beta) },
  { key: "corr", label: "Correlation", title: "How closely it follows the market, −1 to 1", get: (r) => r.corr, show: (r) => num(r.corr) },
  { key: "vol", label: "Volatility", title: "Typical yearly swing", get: (r) => r.vol, show: (r) => pct(r.vol) },
  { key: "cagr", label: "Return / yr", title: "Dividends included", get: (r) => r.cagr, show: (r) => pct(r.cagr) },
  { key: "maxDD", label: "Worst drop", get: (r) => r.maxDD, show: (r) => pct(r.maxDD, 0) },
  { key: "sharpe", label: "Sharpe", title: "Return above cash per unit of risk", get: (r) => r.sharpe, show: (r) => num(r.sharpe) },
  { key: "alpha", label: "Alpha / yr", title: "Return not explained by its beta", get: (r) => r.alpha, show: (r) => pct(r.alpha) },
  { key: "t", label: "t-value", title: "Alpha divided by its uncertainty. Below 2 is indistinguishable from luck.", get: (r) => r.t, show: (r) => num(r.t, 1) },
];

export default function Market({ db }) {
  const [days, setDays] = useState("756"), [set, setSet] = useState("etf");
  const { etf, kinds } = db;
  const list = useMemo(() => (set === "etf" ? kinds("sector", "diversifier") : kinds("stock")), [set]);
  const rows = useMemo(() => summarise(etf, [etf.market, ...list], +days), [list, days]);
  const heatData = useMemo(() => {
    const { cols, days: n } = windowOf(etf, list, +days), C = corrMatrix(cols), o = clusterOrder(C);
    return { n, ids: o.map((i) => list[i].id), names: o.map((i) => list[i].name), M: o.map((i) => o.map((j) => C[i][j])) };
  }, [list, days]);
  const hist = useMemo(() => avgCorrelation(etf, kinds("sector")), []);
  const now = hist.at(-1).value, rank = hist.filter((h) => h.value < now).length / hist.length, m = rows[0];

  return <>
    <div className="filters"><Pick label="Period" value={days} options={PERIODS} onChange={setDays} />
      <Pick label="Assets" value={set} options={[["etf", "Sectors, bonds, gold, foreign"], ["stock", "Large US stocks"]]} onChange={setSet} /></div>
    <Tiles items={[
      { label: "S&P 500 return per year", value: pct(m.cagr) }, { label: "Its volatility", value: pct(m.vol) }, { label: "Its worst drop", value: pct(m.maxDD, 0) },
      { label: "Sector correlation, last 6 months", value: num(now), note: `Higher than ${pct(rank, 0)} of readings since ${mon(hist[0].date)}` },
    ]} />
    <section><h2>What moves together</h2>
      <p>Neighbours in this grid behave alike, so owning both adds little protection. Look for pale or blue squares: those pairs offset each other.{heatData.n < +days && ` Uses ${num(heatData.n / 252, 1)} years, the longest stretch all of them share.`}</p>
      <Heatmap {...heatData} /></section>
    <section><h2>How tightly sectors move together</h2>
      <p>Average correlation between sector pairs over the previous six months. When it spikes, usually in a crash, spreading money across sectors protects least.</p>
      <LineChart label="Average correlation between sectors over time" x={hist.map((h) => h.date)} series={[{ name: "Average correlation", color: "var(--blue)", values: hist.map((h) => h.value) }]} format={(v) => num(v)} formatX={mon} height={220} /></section>
    <section><h2>Every asset against the market</h2>
      <SortTable caption="Risk and return by asset" rows={rows} columns={COLS} initial={{ key: "beta", dir: 1 }} rowKey={(r) => r.asset.id} />
      <p className="dim">{rows.some((r) => !r.full) && "* Listed for less than the chosen period. "}{set === "stock" && "These companies were picked because they are large today, so their past returns look better than an investor could have expected. Use their betas and correlations, not their returns."}</p></section>
  </>;
}
