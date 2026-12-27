import React, { useEffect, useMemo, useState } from "react";
import { runAll, monthly, byDecade, describe } from "./engine/backtest.js";
import { STRATEGIES } from "./engine/strategies.js";
import { growth } from "./engine/stats.js";
import { Pick, Seg, LineChart, SortTable, Tiles, Weights, Loading, useWidth } from "./ui.jsx";
import { pct, num, signed, mon, day } from "./format.js";

// Trying 8 strategies makes a lucky winner likely. 2.73 keeps the chance of any false alarm near 5%.
export const HURDLE = 2.73;
export const verdict = (s) => {
  if (s.t >= HURDLE) return s.factorT == null || s.factorT >= 2 ? "Strong" : "Known tilt";
  return s.t >= 2 ? "Weak" : s.t <= -2 ? "Negative" : "None";
};
const names = (l) => l.map((s) => s.name.toLowerCase()).join(", ");
const cache = new Map(), word = (v) => <span className={`badge ${v === "Strong" ? "yes" : ""}`}>{v}</span>;

/** Each strategy placed by its swings and its return. Up and to the left is better. */
function Risk({ rows, pick, onPick }) {
  const [ref, W] = useWidth(), H = 380, pad = { l: 48, r: 16, t: 16, b: 44 }, ext = (k) => { const v = rows.map((r) => r.stats[k]), a = Math.min(...v), b = Math.max(...v), m = (b - a) * 0.12 || 0.01; return [Math.max(0, a - m), b + m]; };
  const [xa, xb] = ext("vol"), [ya, yb] = ext("cagr"), x = (v) => pad.l + ((v - xa) / (xb - xa)) * (W - pad.l - pad.r), y = (v) => H - pad.b - ((v - ya) / (yb - ya)) * (H - pad.t - pad.b);
  const ticks = (a, b) => { const s = b - a > 0.09 ? 0.02 : 0.01; return Array.from({ length: Math.floor(b / s) - Math.ceil(a / s) + 1 }, (_, i) => (Math.ceil(a / s) + i) * s); };
  // Labels go right of their dot, or left when that would run off or cover another dot; then they step apart.
  const dots = rows.map((r) => ({ r, X: x(r.stats.vol), Y: y(r.stats.cagr), w: r.name.length * 7.2 + 14 })).sort((a, b) => a.Y - b.Y), done = [];
  for (const d of dots) {
    const free = (side, dy) => { const a = side > 0 ? d.X + 10 : d.X - 10 - d.w, b = a + d.w, t = d.Y + dy; return a > pad.l && b < W && done.every((q) => b < q.a || a > q.b || Math.abs(t - q.t) > 15) && dots.every((q) => q === d || q.X < a - 7 || q.X > b + 7 || Math.abs(q.Y - t) > 13) && { a, b, t, side }; };
    let spot = null; for (const dy of [0, 14, -14, 24, -24]) { spot = free(1, dy) || free(-1, dy); if (spot) break; }
    if (spot) { done.push(spot); d.spot = spot; }
  }
  return <div className="chart" ref={ref}><svg width={W} height={H} role="img" aria-label="Return against volatility for each strategy">
    {ticks(ya, yb).map((v) => <g key={v}><line className="grid" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text></g>)}
    {ticks(xa, xb).map((v) => <text key={v} x={x(v)} y={H - pad.b + 20} textAnchor="middle">{pct(v, 0)}</text>)}
    <text x={(W + pad.l) / 2} y={H - 4} textAnchor="middle">Volatility. Height shows return per year.</text>
    {dots.map((d) => { const mk = d.r.id === "market", on = d.r.id === pick; return <g key={d.r.id} onClick={() => !mk && onPick(d.r.id)} style={{ cursor: mk ? "default" : "pointer" }}><circle cx={d.X} cy={d.Y} r="16" fill="transparent" /><circle cx={d.X} cy={d.Y} r={on ? 8 : 6} fill={mk ? "var(--ink2)" : "var(--blue)"} fillOpacity={mk || on ? 1 : 0.5} className="dot"><title>{`${d.r.name}: ${pct(d.r.stats.cagr)} a year, volatility ${pct(d.r.stats.vol)}`}</title></circle>
      {d.spot && <text x={d.spot.side > 0 ? d.X + 13 : d.X - 13} y={d.spot.t + 4} textAnchor={d.spot.side > 0 ? "start" : "end"} className={on ? "strong" : ""}>{d.r.name}</text>}</g>; })}
  </svg></div>;
}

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
  if (!cur) return <Loading>Running {STRATEGIES.length} strategies through history…</Loading>;

  const has = res.all[0].stats.factorT != null, mk = view.mkt;
  const richer = res.all.filter((s) => s.stats.cagr > mk.cagr), strong = res.all.filter((s) => verdict(s.stats) === "Strong"), tilt = res.all.filter((s) => verdict(s.stats) === "Known tilt"), calmer = res.all.filter((s) => s.stats.sharpe > mk.sharpe);
  const rows = [{ id: "market", name: "The market", short: "Buy and hold", stats: { ...mk, beta: 1, turnover: 0 } }, ...res.all];
  const cols = [
    { key: "name", label: "Strategy", get: (r) => r.name, show: (r) => <><b>{r.name}</b> <span className="dim">{r.short}</span></> },
    { key: "ev", label: "Evidence", get: (r) => (r.id === "market" ? "" : verdict(r.stats)), show: (r) => (r.id === "market" ? "–" : word(verdict(r.stats))) },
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

  const st = cur.stats, money = (v) => `$${v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 10 ? v.toFixed(0) : +v.toFixed(2)}`;
  return <>
    <div className="filters" style={{ marginTop: 4 }}><div className="field">History<Seg label="History" value={setId} options={db.labs.map((l) => [l.id, l.name])} onChange={setSetId} /></div>
      <Pick label="Trading cost" value={cost} options={[["0", "None"], ["5", "0.05% per trade"], ["10", "0.10% per trade"], ["25", "0.25% per trade"]]} onChange={setCost} />
      <label className="check"><input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} />Scale to the market's risk, borrowing up to 2×</label></div>
    <div className={res.key === key ? "" : "stale"}>
      <section className="hero"><h2>{richer.length === 0 ? "No strategy returned more than the market" : `${richer.length} of ${res.all.length} strategies returned more than the market`}</h2>
        <p>{calmer.length || "None"} earned more per unit of risk. {strong.length ? `The evidence is strong for ${names(strong)}.` : tilt.length ? `Only ${names(tilt)} did better than luck easily explains, and known factors account for the gain.` : "None did well enough to rule out luck."} Covers {day(cur.bt.dates[0])} to {day(cur.bt.dates.at(-1))}, before tax.</p>
        <Seg label="Strategy" value={pick} options={res.all.map((r) => [r.id, r.name])} onChange={setPick} />
        <LineChart area log label={`Growth of $1 in ${cur.name} and in the market`} x={view.x} height={320} series={[{ name: "The market", color: "var(--ref)", values: view.m }, { name: cur.name, color: "var(--blue)", values: view.s }]} format={money} formatX={mon} />
        <Tiles items={[{ label: "$1 became", value: money(view.s.at(-1)), note: `The market: ${money(view.m.at(-1))}` }, { label: "Return per year", value: pct(st.cagr), note: `The market: ${pct(mk.cagr)}` }, { label: "Worst drop", value: pct(st.maxDD, 0), note: `The market: ${pct(mk.maxDD, 0)}` }, { label: "Evidence of skill", value: verdict(st), note: `t-value ${num(st.t, 1)}; ${HURDLE} is needed` }]} /></section>
      <p className="dim" style={{ marginTop: 14 }}><b>{cur.name}:</b> {cur.what} {cur.bt.wiped && `It lost everything on ${day(cur.bt.wiped)}. `}It trades {num(st.turnover, 1)}× the portfolio's value a year. Each step up the chart is a multiplication, so equal slopes mean equal growth.</p>
      <section className="two"><section><h2>Risk against return</h2><p>Higher earns more. Further left swings less.</p><Risk rows={rows} pick={pick} onPick={setPick} /></section>
        <section><h2>{cur.name}, decade by decade</h2><p>Yearly return, next to the market's.</p><div className="scroll"><table><thead><tr><th>Decade</th><th>Strategy</th><th>Market</th><th>Difference</th></tr></thead><tbody>{view.dec.map((d) => <tr key={d.decade}><td>{d.decade}s</td><td>{pct(d.strat)}</td><td>{pct(d.mkt)}</td><td className={d.diff > 0 ? "up" : "down"}>{signed(d.diff)}</td></tr>)}</tbody></table></div></section></section>
      <section><h2>All strategies</h2><p>Select one to see it above. Each month's choice uses only data available the day before.</p>
        <SortTable caption="Strategy results" rows={rows} columns={cols} initial={{ key: "sharpe", dir: -1 }} rowKey={(r) => r.id} selected={pick} onSelect={(id) => id !== "market" && setPick(id)} />
        <p className="dim">“Known tilt” means the gain disappears once you account for factors that cheap funds already sell.</p></section>
      <section><h2>What {cur.name.toLowerCase()} holds now</h2><p>Chosen at the start of {mon(cur.bt.dates.at(-1))}. Red bars are bets against.{cur.id === "neutral" && latest.reduce((q, x) => q + Math.max(0, -x.w), 0) < 0.05 && " They are tiny because the low-beta group has almost no market exposure at the moment, so there is little to cancel."}</p><div style={{ maxWidth: 760 }}><Weights rows={[...latest.map((x) => ({ name: x.name, w: x.w })), ...(Math.abs(inCash) > 0.005 ? [{ name: inCash > 0 ? "Cash" : "Borrowed", w: inCash }] : [])]} /></div></section>
    </div></>;
}
