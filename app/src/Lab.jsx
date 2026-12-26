import React, { useEffect, useMemo, useState } from "react";
import { runAll, monthly, byDecade, describe } from "./engine/backtest.js";
import { STRATEGIES } from "./engine/strategies.js";
import { growth } from "./engine/stats.js";
import { Pick, LineChart, SortTable } from "./ui.jsx";
import { pct, num, signed, mon, day } from "./format.js";

// Trying 8 strategies makes a lucky winner likely. 2.73 keeps the chance of any false alarm near 5%.
export const HURDLE = 2.73;
export const verdict = (s) => {
  if (s.t >= HURDLE) return s.factorT == null || s.factorT >= 2 ? "Strong" : "Known tilt";
  return s.t >= 2 ? "Weak" : s.t <= -2 ? "Negative" : "None";
};
const names = (l) => l.map((s) => s.name.toLowerCase()).join(", ");
const cache = new Map();

export default function Lab({ db }) {
  const [setId, setSetId] = useState("long"), [cost, setCost] = useState("10"), [match, setMatch] = useState(false), [pick, setPick] = useState("neutral"), [res, setRes] = useState(null);
  const lab = db.labs.find((l) => l.id === setId), key = `${setId}|${cost}|${match}`;
  useEffect(() => {
    if (cache.has(key)) return setRes(cache.get(key));
    const t = setTimeout(() => { const r = { key, assets: lab.data.assets, all: runAll(lab.data, { costBps: +cost, matchRisk: match }) }; cache.set(key, r); setRes(r); }, 30);
    return () => clearTimeout(t);
  }, [key]);

  const cur = res?.all.find((s) => s.id === pick);
  const view = useMemo(() => {
    if (!cur) return null;
    const m = monthly(cur.bt.dates, [cur.bt.r, cur.bt.mkt]);
    return { x: m.keys.map((k) => k * 100 + 1), s: growth(m.series[0]), m: growth(m.series[1]), dec: byDecade(cur.bt), mkt: describe(cur.bt.mkt, cur.bt.mkt, cur.bt.rf) };
  }, [cur]);
  if (!cur) return <p className="busy">Running {STRATEGIES.length} strategies through history…</p>;

  const has = res.all[0].stats.factorT != null, mk = view.mkt;
  const richer = res.all.filter((s) => s.stats.cagr > mk.cagr), strong = res.all.filter((s) => verdict(s.stats) === "Strong"), tilt = res.all.filter((s) => verdict(s.stats) === "Known tilt"), calmer = res.all.filter((s) => s.stats.sharpe > mk.sharpe);
  const rows = [{ id: "market", name: "The market", short: "Buy and hold", stats: { ...mk, beta: 1, turnover: 0 } }, ...res.all];
  const cols = [
    { key: "name", label: "Strategy", get: (r) => r.name, show: (r) => <><b>{r.name}</b> <span className="dim">{r.short}</span></> },
    { key: "ev", label: "Evidence", get: (r) => (r.id === "market" ? "" : verdict(r.stats)), show: (r) => (r.id === "market" ? "–" : verdict(r.stats)) },
    { key: "cagr", label: "Return / yr", get: (r) => r.stats.cagr, show: (r) => pct(r.stats.cagr) },
    { key: "vol", label: "Volatility", get: (r) => r.stats.vol, show: (r) => pct(r.stats.vol) },
    { key: "sharpe", label: "Sharpe", title: "Return above cash per unit of risk", get: (r) => r.stats.sharpe, show: (r) => num(r.stats.sharpe) },
    { key: "maxDD", label: "Worst drop", get: (r) => r.stats.maxDD, show: (r) => pct(r.stats.maxDD, 0) },
    { key: "beta", label: "Beta", get: (r) => r.stats.beta, show: (r) => num(r.stats.beta) },
    { key: "alpha", label: "Alpha / yr", title: "Return beyond what its beta earned", get: (r) => r.stats.alpha, show: (r) => pct(r.stats.alpha) },
    { key: "t", label: "t-value", title: `Alpha divided by its uncertainty. The bar here is ${HURDLE}, because eight strategies were tried.`, get: (r) => r.stats.t, show: (r) => num(r.stats.t, 1) },
    ...(has ? [{ key: "ft", label: "t after known factors", title: "The same, after also accounting for size, value, profitability, investment and momentum. A tough test: those factors are measured before trading costs.", get: (r) => r.stats.factorT, show: (r) => num(r.stats.factorT, 1) }] : []),
    { key: "won", label: "10-yr wins", title: "Share of ten-year stretches that ended ahead of the market", get: (r) => r.stats.won10, show: (r) => (r.stats.won10 == null ? "–" : pct(r.stats.won10, 0)) },
  ];
  const latest = cur.bt.weights.map((w, i) => ({ name: res.assets[i].name, id: res.assets[i].id, w })).filter((x) => Math.abs(x.w) > 0.004).sort((a, b) => b.w - a.w);
  const inCash = 1 - latest.reduce((s, x) => s + x.w, 0);

  return <>
    <div className="filters"><Pick label="History" value={setId} options={db.labs.map((l) => [l.id, l.name])} onChange={setSetId} />
      <Pick label="Trading cost" value={cost} options={[["0", "None"], ["5", "0.05% per trade"], ["10", "0.10% per trade"], ["25", "0.25% per trade"]]} onChange={setCost} />
      <label className="check"><input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} />Scale to the market's risk, borrowing up to 2×</label></div>
    <div className={res.key === key ? "" : "stale"}>
      <section className="lead"><h2>{richer.length === 0 ? "No strategy returned more than the market" : `${richer.length} of ${res.all.length} strategies returned more than the market`}</h2>
        <p>{calmer.length || "None"} earned more per unit of risk. {strong.length ? `The evidence is strong for ${names(strong)}.` : tilt.length ? `Only ${names(tilt)} did better than luck easily explains, and known factors account for the gain.` : "None did well enough to rule out luck."} Covers {day(cur.bt.dates[0])} to {day(cur.bt.dates.at(-1))}, before tax.</p></section>
      <SortTable caption="Strategy results" rows={rows} columns={cols} initial={{ key: "sharpe", dir: -1 }} rowKey={(r) => r.id} selected={pick} onSelect={(id) => id !== "market" && setPick(id)} />
      <p className="dim">Select a strategy for details. Each month's choice uses only data available the day before. “Known tilt” means the gain disappears once you account for factors that cheap funds already sell.</p>
      <section><h2>{cur.name} against the market</h2><p>{cur.what}</p>
        <LineChart log label={`Growth of $1 in ${cur.name} and in the market`} x={view.x} series={[{ name: "The market", color: "var(--ink2)", values: view.m }, { name: cur.name, color: "var(--blue)", values: view.s }]} format={(v) => `$${v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 10 ? v.toFixed(0) : +v.toFixed(2)}`} formatX={mon} />
        <p className="dim">{cur.bt.wiped && `Lost everything on ${day(cur.bt.wiped)}. `}Growth of $1. Each step up the scale is a multiplication, so equal slopes mean equal growth. It trades {num(cur.stats.turnover, 1)}× the portfolio's value a year.</p>
        <div className="two"><div><h3>By decade</h3><div className="scroll"><table><thead><tr><th>Decade</th><th>Strategy</th><th>Market</th><th>Difference</th></tr></thead><tbody>{view.dec.map((d) => <tr key={d.decade}><td>{d.decade}s</td><td>{pct(d.strat)}</td><td>{pct(d.mkt)}</td><td>{signed(d.diff)}</td></tr>)}</tbody></table></div></div>
          <div><h3>Latest choice</h3><div className="scroll"><table><thead><tr><th>Holding</th><th>Weight</th></tr></thead><tbody>{latest.map((x) => <tr key={x.id}><td>{x.name}</td><td>{pct(x.w, 0)}</td></tr>)}{Math.abs(inCash) > 0.005 && <tr><td>{inCash > 0 ? "Cash" : "Borrowed"}</td><td>{pct(Math.abs(inCash), 0)}</td></tr>}</tbody></table></div><p className="dim">Chosen at the start of {mon(cur.bt.dates.at(-1))}.</p></div></div></section>
    </div></>;
}
