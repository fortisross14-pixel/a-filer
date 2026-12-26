import React, { useEffect, useMemo, useState } from "react";
import { analyse, offset, replay, windowOf } from "./engine/portfolio.js";
import { shrunkCov, variance } from "./engine/covariance.js";
import { minVariance, betaRange } from "./engine/optimize.js";
import { beta as betaOf, dot } from "./engine/stats.js";
import { Tiles, Pick } from "./ui.jsx";
import { PERIODS } from "./Market.jsx";
import { pct, num, usd, signed } from "./format.js";

const KEY = "a-filer:holdings", START = [["AAPL", 10000], ["NVDA", 8000], ["JPM", 6000], ["XLE", 4000]];
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) && v.length ? v : START; } catch { return START; } };

function Bars({ groups }) {
  const top = Math.max(...groups.flatMap((g) => [g.money, g.risk]), 0.01), bar = (v, c) => <div className="track"><i style={{ width: `${(Math.max(0, v) / top) * 100}%`, background: c }} /><span>{pct(v, 0)}</span></div>;
  return <div className="bars"><div className="legend"><span><i className="sq" style={{ background: "var(--blue)" }} />Share of money</span><span><i className="sq" style={{ background: "var(--orange)" }} />Share of risk</span></div>
    {groups.map((g) => <div className="bar" key={g.group}><span>{g.group}</span><div>{bar(g.money, "var(--blue)")}{bar(g.risk, "var(--orange)")}</div></div>)}</div>;
}

export default function Portfolio({ db }) {
  const { etf, kinds } = db, byId = useMemo(() => new Map(etf.assets.map((a) => [a.id, a])), []);
  const [rows, setRows] = useState(read), [days, setDays] = useState("756"), [cash, setCash] = useState(null), [target, setTarget] = useState(0.6), [cap, setCap] = useState("0.25");
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* private mode: nothing to keep */ } }, [rows]);

  const holdings = rows.filter(([id, v]) => byId.has(id) && v > 0).map(([id, value]) => ({ asset: byId.get(id), value }));
  const sig = JSON.stringify([rows, days]);
  const a = useMemo(() => holdings.length && analyse(etf, holdings, +days), [sig]);
  const crises = useMemo(() => (holdings.length ? replay(etf, holdings) : []), [sig]);
  const pool = useMemo(() => kinds("sector", "diversifier"), []);
  const budget = cash ?? (a ? Math.round(a.total / 4 / 100) * 100 : 0);
  const off = useMemo(() => { if (!a || !(budget > 0)) return null; const own = new Set(holdings.map((h) => h.asset.id)); return offset(etf, holdings, pool.filter((p) => !own.has(p.id)), budget, +days); }, [sig, budget]);
  const build = useMemo(() => {
    const win = windowOf(etf, pool, +days), { S } = shrunkCov(win.cols), betas = win.cols.map((c) => betaOf(c, win.mkt)), range = betaRange(betas, +cap);
    const w = minVariance(S, { cap: +cap, betas, targetBeta: target });
    return { range, w: w && pool.map((asset, i) => ({ asset, w: w[i] })).filter((x) => x.w > 0.004).sort((x, y) => y.w - x.w), vol: w && Math.sqrt(variance(S, w) * 252), beta: w && dot(w, betas) };
  }, [target, cap, days]);

  const used = new Set(rows.map((r) => r[0])), set = (i, r) => setRows(rows.map((x, k) => (k === i ? r : x)));
  const groups = [["Sector funds", kinds("sector")], ["Bonds, gold, foreign", kinds("diversifier")], ["Stocks", kinds("stock")], ["Whole market", kinds("market")]];
  return <>
    <div className="filters"><Pick label="Measure risk over" value={days} options={PERIODS} onChange={setDays} /></div>
    <section><h2>What you hold</h2>
      <div className="holdings">{rows.map(([id, v], i) => <div key={i}>
        <select aria-label={`Holding ${i + 1}`} value={id} onChange={(e) => set(i, [e.target.value, v])}>{groups.map(([g, l]) => <optgroup key={g} label={g}>{l.map((x) => <option key={x.id} value={x.id} disabled={x.id !== id && used.has(x.id)}>{x.id} · {x.name}</option>)}</optgroup>)}</select>
        <input aria-label={`Value of ${id} in dollars`} type="number" min="0" step="100" value={v || ""} onChange={(e) => set(i, [id, Math.max(0, +e.target.value)])} />
        <button className="quiet" aria-label={`Remove ${id}`} onClick={() => setRows(rows.filter((_, k) => k !== i))}>Remove</button></div>)}
        <button onClick={() => { const n = etf.assets.find((x) => !used.has(x.id)); if (n) setRows([...rows, [n.id, 1000]]); }}>Add a holding</button></div>
      <p className="dim">Amounts in dollars. Saved only in this browser.</p></section>
    {!a ? <p>Add a holding to see its risk.</p> : <>
      <Tiles items={[
        { label: "Beta to the market", value: num(a.beta), note: `If the S&P 500 falls 10%, expect about ${pct(-a.beta * 0.1)}` },
        { label: "Volatility", value: pct(a.vol), note: `S&P 500: ${pct(a.mktVol)}` },
        { label: "Risk that is just the market", value: pct(a.marketShare, 0), note: "The rest comes from your own choices" },
        { label: "Risk removed by mixing", value: pct(a.diversified, 0), note: "Compared with holdings that all move together" },
      ]} />
      {a.days < +days - 5 && <p className="dim">Measured over {num(a.days / 252, 1)} years: one of your holdings has no longer history.</p>}
      <section><h2>Where the risk sits</h2><p>An orange bar longer than its blue one means that group takes more risk than its share of the money.</p><Bars groups={a.groups} /></section>
      <section><h2>Offset your market exposure</h2>
        <div className="two"><div><h3>Hedge it</h3>
          {a.beta > 0 ? <p>Short <b>{usd(a.beta * a.total)}</b> of the S&P 500 (SPY or futures). Beta goes to 0 and volatility from {pct(a.vol)} to <b>{pct(a.hedgedVol)}</b>.</p> : <p>Your beta is already at or below zero, so there is nothing to hedge.</p>}
          <p className="dim">This also cancels the market's return. You are left with roughly cash interest plus whatever your picks earn beyond their beta, minus borrowing fees. Shorting can lose more than you put in.</p></div>
        <div><h3>Add things that offset it</h3>
          <label className="field">New money to invest<input type="number" min="0" step="100" value={budget || ""} onChange={(e) => setCash(Math.max(0, +e.target.value))} /></label>
          {off && <><ul className="plain">{off.buys.map((b) => <li key={b.asset.id}><b>{usd(b.value)}</b> {b.asset.id} · {b.asset.name}</li>)}</ul>
            <p>Beta {num(a.beta)} → <b>{num(off.beta)}</b>, volatility {pct(a.vol)} → <b>{pct(off.vol)}</b>.</p></>}
          <p className="dim">The purchases that cut total risk the most, from the funds here. No shorting, and at most half in any one.</p></div></div></section>
      {crises.length > 0 && <section><h2>Your mix in past sell-offs</h2>
        <div className="scroll"><table><thead><tr><th>Period</th><th>Your mix</th><th>S&P 500</th><th>Difference</th></tr></thead><tbody>{crises.map((c) => <tr key={c.name}><td>{c.name}{c.missing > 0 && <span className="dim"> ({c.missing} not yet listed)</span>}</td><td>{pct(c.port)}</td><td>{pct(c.mkt)}</td><td>{signed(c.port - c.mkt)}</td></tr>)}</tbody></table></div></section>}
    </>}
    <section><h2>Build one from scratch</h2><p>Pick how much market movement you want. This finds the calmest mix of funds with that beta.</p>
      <div className="filters"><label className="field">Target beta: {num(target)}<input type="range" min="0" max="1.2" step="0.05" value={target} onChange={(e) => setTarget(+e.target.value)} /></label>
        <Pick label="Most in one fund" value={cap} options={[["0.15", "15%"], ["0.25", "25%"], ["0.4", "40%"]]} onChange={setCap} /></div>
      {build.w ? <><p>Predicted volatility <b>{pct(build.vol)}</b>, beta <b>{num(build.beta)}</b>.</p>
        <div className="scroll"><table className="narrow"><thead><tr><th>Fund</th><th>Weight</th></tr></thead><tbody>{build.w.map((x) => <tr key={x.asset.id}><td><b>{x.asset.id}</b> <span className="dim">{x.asset.name}</span></td><td>{pct(x.w)}</td></tr>)}</tbody></table></div>
        <button onClick={() => setRows(build.w.map((x) => [x.asset.id, Math.round(x.w * (a?.total || 10000))]))}>Replace my holdings with this</button></>
        : <p>These funds can only reach a beta between {num(build.range[0])} and {num(build.range[1])} with that limit.</p>}</section>
  </>;
}
