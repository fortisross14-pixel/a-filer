import React, { useMemo, useState } from "react";
import { summarise, corrMatrix, clusterOrder, avgCorrelation } from "./engine/market.js";
import { windowOf } from "./engine/portfolio.js";
import { growth } from "./engine/stats.js";
import { Tiles, Seg, LineChart, SortTable, Heatmap, MoveMap, Spark } from "./ui.jsx";
import { pct, num, mon, day, signed } from "./format.js";

export const PERIODS = [["252", "1 year"], ["756", "3 years"], ["1260", "5 years"], ["2520", "10 years"]];
const COLS = [
  { key: "id", label: "Asset", get: (r) => r.asset.id, show: (r) => <><b>{r.asset.id}</b> <span className="dim">{r.asset.name}{r.full ? "" : " *"}</span></> },
  { key: "year", label: "Past year", lean: true, get: (r) => r.year.at(-1), show: (r) => <Spark values={r.year} w={84} /> },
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
  const [days, setDays] = useState("756"), [set, setSet] = useState("etf"), [span, setSpan] = useState("21");
  const { etf, kinds } = db;
  const list = useMemo(() => (set === "etf" ? kinds("sector", "diversifier") : kinds("stock")), [set]);
  const rows = useMemo(() => summarise(etf, [etf.market, ...list], +days).map((r) => ({ ...r, year: growth(r.asset.r.slice(-252).filter((x) => x != null)) })), [list, days]);
  const heatData = useMemo(() => {
    const { cols, days: n } = windowOf(etf, list, +days), C = corrMatrix(cols), o = clusterOrder(C);
    return { n, ids: o.map((i) => list[i].id), names: o.map((i) => list[i].name), M: o.map((i) => o.map((j) => C[i][j])) };
  }, [list, days]);
  const hist = useMemo(() => avgCorrelation(etf, kinds("sector")), []);
  const now = hist.at(-1).value, rank = hist.filter((h) => h.value < now).length / hist.length, m = rows[0];

  const run = useMemo(() => { const x = etf.dates.slice(-days), v = growth(etf.mkt.slice(-days)), k = Math.max(1, Math.floor(x.length / 500)), thin = (a) => a.filter((_, i) => i % k === 0 || i === a.length - 1); return { x: thin(x), v: thin(v) }; }, [days]);
  const moves = useMemo(() => list.map((a) => ({ name: a.name, v: a.r.slice(-span).reduce((v, x) => v * (1 + (x ?? 0)), 1) - 1 })), [list, span]), ups = moves.filter((q) => q.v > 0).length;
  const pairs = useMemo(() => { const out = []; heatData.M.forEach((r, i) => r.forEach((v, j) => { if (j < i) out.push({ v, a: heatData.names[i], b: heatData.names[j] }); })); return out.sort((a, b) => a.v - b.v); }, [heatData]);
  const Assets = <Seg label="Assets" value={set} options={[["etf", "Funds"], ["stock", "Large US shares"]]} onChange={setSet} />;

  return <>
    <section className="hero"><div className="head"><div><div className="eyebrow">S&P 500, past {PERIODS.find((p) => p[0] === days)[1]}</div><div className="big">{signed(run.v.at(-1) - 1)}</div><p>{signed(etf.mkt.at(-1), 2)} on {day(etf.asOf)}. Dividends included.</p></div><Seg label="Period" value={days} options={PERIODS} onChange={setDays} /></div>
      <LineChart area label="S&P 500 return over the period" x={run.x} height={300} series={[{ name: "S&P 500", color: "var(--blue)", values: run.v.map((v) => v - 1) }]} format={(v) => signed(v, 0)} formatX={day} />
      <Tiles items={[
        { label: "Return per year", value: pct(m.cagr) }, { label: "Volatility", value: pct(m.vol), note: "Typical yearly swing" }, { label: "Worst drop", value: pct(m.maxDD, 0), note: "From a peak, in this period" },
        { label: "Sector correlation", value: num(now), note: `Last 6 months. Higher than ${pct(rank, 0)} of readings since ${mon(hist[0].date)}` },
      ]} /></section>
    <section><div className="head"><div><h2>{ups} of {moves.length} rose {span === "1" ? "on the last day" : span === "21" ? "over the past month" : "over the past year"}</h2></div><div className="row" style={{ margin: 0 }}>{Assets}<Seg label="Moves over" value={span} options={[["1", "Day"], ["21", "Month"], ["252", "Year"]]} onChange={setSpan} /></div></div>
      <MoveMap rows={moves} format={(v) => signed(v, Math.abs(v) < 0.0995 ? 1 : 0)} /></section>
    <section><div className="head"><div><h2>What moves together</h2>
      <p>Neighbours in this grid behave alike, so owning both adds little protection. Pale or blue squares offset each other.{heatData.n < +days && ` Uses ${num(heatData.n / 252, 1)} years, the longest stretch all of them share.`}</p></div>{Assets}</div>
      <div className="corr"><Heatmap {...heatData} /><div><h3>Best offsets</h3><p className="dim">Pairs that moved least alike</p><ul className="plain">{pairs.slice(0, 5).map((q) => <li key={q.a + q.b}><span>{q.a} <span className="dim">and</span> {q.b}</span><b>{num(q.v)}</b></li>)}</ul>
        <h3 style={{ marginTop: 28 }}>Nearly the same bet</h3><p className="dim">Owning both adds little</p><ul className="plain">{pairs.slice(-5).reverse().map((q) => <li key={q.a + q.b}><span>{q.a} <span className="dim">and</span> {q.b}</span><b>{num(q.v)}</b></li>)}</ul></div></div></section>
    <section><h2>How tightly sectors move together</h2>
      <p>Average correlation between sector pairs over the previous six months. When it spikes, usually in a crash, spreading money across sectors protects least.</p>
      <LineChart area label="Average correlation between sectors over time" x={hist.map((h) => h.date)} series={[{ name: "Average correlation", color: "var(--blue)", values: hist.map((h) => h.value) }]} format={(v) => num(v)} formatX={mon} height={260} /></section>
    <section><div className="head"><div><h2>Every asset against the market</h2></div>{Assets}</div>
      <SortTable caption="Risk and return by asset" rows={rows} columns={COLS} initial={{ key: "beta", dir: 1 }} rowKey={(r) => r.asset.id} />
      <p className="dim">{rows.some((r) => !r.full) && "* Listed for less than the chosen period. "}{set === "stock" && "These companies were picked because they are large today, so their past returns look better than an investor could have expected. Use their betas and correlations, not their returns."}</p></section>
  </>;
}
