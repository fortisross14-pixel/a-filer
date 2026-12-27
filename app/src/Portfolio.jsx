import React, { useEffect, useMemo, useState } from "react";
import { analyse, offset, replay, windowOf } from "./engine/portfolio.js";
import { shrunkCov, variance } from "./engine/covariance.js";
import { minVariance, betaRange } from "./engine/optimize.js";
import { beta as betaOf, dot } from "./engine/stats.js";
import { growth } from "./engine/stats.js";
import { Tiles, Pick, Seg, LineChart, Spark, Pairs, Weights, Range } from "./ui.jsx";
import { PERIODS } from "./Market.jsx";
import { pct, num, usd, signed, day } from "./format.js";

const KEY = "a-filer:holdings", START = [["AAPL", 10000], ["NVDA", 8000], ["JPM", 6000], ["XLE", 4000]];
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) && v.length ? v : START; } catch { return START; } };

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
  const line = useMemo(() => {
    if (!a) return null;
    const k = Math.max(1, Math.floor(a.r.length / 500)), thin = (v) => v.filter((_, i) => i % k === 0 || i === v.length - 1), x = etf.dates.slice(a.from);
    return { x: thin(x), mine: thin(growth(a.r)), mkt: thin(growth(a.mkt)) };
  }, [a]);
  const list = <section className="panel hold"><h2>What you hold</h2>
    <div className="holdings">{rows.map(([id, v], i) => { const h = byId.get(id), year = h ? h.r.slice(-252).filter((x) => x != null) : [], k = holdings.findIndex((q) => q.asset.id === id); return <div className="holding" key={i}>
      <select aria-label={`Holding ${i + 1}`} value={id} onChange={(e) => set(i, [e.target.value, v])}>{groups.map(([g, l]) => <optgroup key={g} label={g}>{l.map((x) => <option key={x.id} value={x.id} disabled={x.id !== id && used.has(x.id)}>{x.id} · {x.name}</option>)}</optgroup>)}</select>
      <small>{k >= 0 && `${pct(a.w[k], 0)} of money, beta ${num(a.betas[k])}`}</small>
      <Spark values={growth(year)} />
      <input aria-label={`Value of ${id} in dollars`} type="number" inputMode="numeric" min="0" step="100" value={v || ""} onChange={(e) => set(i, [id, Math.max(0, +e.target.value)])} />
      <button className="quiet" aria-label={`Remove ${id}`} onClick={() => setRows(rows.filter((_, q) => q !== i))}>×</button></div>; })}</div>
    <button onClick={() => { const n = etf.assets.find((x) => !used.has(x.id)); if (n) setRows([...rows, [n.id, 1000]]); }}>Add a holding</button>
    <p className="dim" style={{ margin: "14px 0 0" }}>Amounts in dollars, saved only in this browser. Small lines show the past year.</p>
    {a && <p className="dim foot" style={{ marginBottom: 0 }}><b>About the chart.</b> It holds today's mix at the same proportions throughout. You chose it knowing how these did, so past gains here say little about the future.{a.days < +days - 5 && ` It covers ${num(a.days / 252, 1)} years, because one holding has no longer history.`}</p>}</section>;
  if (!a) return <div className="split"><section className="hero"><h2>Add a holding to see its risk</h2><p>Choose funds or shares and how much you have in each.</p></section>{list}</div>;
  const today = a.r.at(-1), total = line.mine.at(-1) - 1, mkt = line.mkt.at(-1) - 1;
  return <>
    <div className="split"><section className="hero">
      <div className="head"><div><div className="eyebrow">Your portfolio</div><div className="big">{usd(a.total)}</div><p>{signed(today, 2)} ({today >= 0 ? "+" : "−"}{usd(Math.abs(today) * a.total)}) on {day(etf.asOf)}</p></div>
        <Seg label="Measure over" value={days} options={PERIODS} onChange={setDays} /></div>
      <LineChart area label="Return of your mix and of the S&P 500" x={line.x} height={300} series={[{ name: `S&P 500 ${signed(mkt, 0)}`, color: "var(--ref)", values: line.mkt.map((v) => v - 1) }, { name: `Your mix ${signed(total, 0)}`, color: "var(--blue)", values: line.mine.map((v) => v - 1) }]} format={(v) => signed(v, 0)} formatX={day} />
      <Tiles items={[
        { label: "Beta to the market", value: num(a.beta), note: `If the S&P 500 falls 10%, expect about ${pct(-a.beta * 0.1)}` },
        { label: "Volatility", value: pct(a.vol), note: `S&P 500: ${pct(a.mktVol)}` },
        { label: "Risk that is just the market", value: pct(a.marketShare, 0), note: "The rest comes from your own choices" },
        { label: "Risk removed by mixing", value: pct(a.diversified, 0), note: "Compared with holdings that all move together" },
      ]} /></section>{list}</div>
    <section className="two"><section><h2>Where the risk sits</h2><p>A longer orange bar means that group takes more risk than its share of the money.</p>
      <Pairs rows={a.groups.map((g) => ({ name: g.group, a: g.money, b: g.risk }))} names={[["Share of money", "var(--blue)"], ["Share of risk", "var(--orange)"]]} format={(v) => pct(v, 0)} /></section>
      {crises.length > 0 && <section><h2>Your mix in past sell-offs</h2><p>How far today's mix would have fallen, next to the market.</p>
        <Pairs rows={crises.map((c) => ({ name: c.name, note: c.missing > 0 ? `${c.missing} not yet listed` : "", a: c.port, b: c.mkt }))} names={[["Your mix", "var(--blue)"], ["S&P 500", "var(--ref)"]]} format={(v) => pct(v)} /></section>}</section>
    <section><h2>Offset your market exposure</h2><p>Two ways to make the portfolio depend less on the market.</p>
      <div className="two" style={{ gap: 24, marginTop: 20 }}><div className="panel"><h3>Hedge it</h3>
        {a.beta > 0 ? <><p>Short {usd(a.beta * a.total)} of the S&P 500, with SPY or futures.</p><div className="shift"><div>Beta<b>{num(a.beta)} → 0</b></div><div>Volatility<b>{pct(a.vol)} → {pct(a.hedgedVol)}</b></div></div></> : <p>Your beta is already at or below zero, so there is nothing to hedge.</p>}
        <p className="dim">This also cancels the market's return. You are left with roughly cash interest plus whatever your picks earn beyond their beta, minus borrowing fees. Shorting can lose more than you put in.</p></div>
      <div className="panel"><h3>Add things that offset it</h3>
        <label className="field" style={{ maxWidth: 220 }}>New money to invest<input type="number" inputMode="numeric" min="0" step="100" value={budget || ""} onChange={(e) => setCash(Math.max(0, +e.target.value))} /></label>
        {off && <><ul className="plain">{off.buys.map((b) => <li key={b.asset.id}><span><b>{b.asset.id}</b> <span className="dim">{b.asset.name}</span></span><b>{usd(b.value)}</b></li>)}</ul>
          <div className="shift"><div>Beta<b>{num(a.beta)} → {num(off.beta)}</b></div><div>Volatility<b>{pct(a.vol)} → {pct(off.vol)}</b></div></div></>}
        <p className="dim">The purchases that cut total risk the most, from the funds here. No shorting, and at most half in any one.</p></div></div></section>
    <section><h2>Build one from scratch</h2><p>Pick how much market movement you want. This finds the calmest mix of funds with that beta.</p>
      <div className="two" style={{ marginTop: 20 }}><div>
        <label className="slider">
          <span>Target beta<b>{num(target)}</b></span><Range min={0} max={1.2} step={0.05} value={target} onChange={setTarget} /></label>
        <div className="field" style={{ margin: "14px 0 20px", justifyItems: "start" }}>Most in one fund<Seg label="Most in one fund" value={cap} options={[["0.15", "15%"], ["0.25", "25%"], ["0.4", "40%"]]} onChange={setCap} /></div>
        {build.w && <><div className="shift"><div>Predicted volatility<b>{pct(build.vol)}</b></div><div>Beta<b>{num(build.beta)}</b></div></div>
          <button onClick={() => { setRows(build.w.map((x) => [x.asset.id, Math.round(x.w * a.total)])); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Replace my holdings with this</button></>}</div>
        {build.w ? <Weights rows={build.w.map((x) => ({ id: x.asset.id, name: x.asset.name, w: x.w }))} /> : <p>These funds can only reach a beta between {num(build.range[0])} and {num(build.range[1])} with that limit.</p>}</div></section>
  </>;
}
