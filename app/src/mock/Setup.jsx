import React, { useMemo } from "react";
import { DEFAULTS } from "../engine/invest/model.js";
import { ACCOUNT } from "../engine/day/sim.js";
import { RULES, ruleById } from "../engine/day/strategies.js";
import { ACCOUNTS, CHECKED } from "../engine/mock/accounts.js";
import { nextSession, onOrAfter, addMonths } from "../engine/mock/calendar.js";
import { Seg, Pick, Slider, LineChart } from "../ui.jsx";
import { usd, day as fmtDay } from "../format.js";
import { calc, useSessions } from "./useRun.js";
import { tuned, settings } from "./Mock.jsx";
import { cash, weekday, axis } from "./words.js";

// European investor rules keep US-listed funds from most private investors there, whichever broker they use.
const sellsFunds = (a, home) => a.funds && (a.id !== "ibkr" || home === "usd");
const iso = (d) => `${Math.floor(d / 1e4)}-${String(Math.floor(d / 100) % 100).padStart(2, "0")}-${String(d % 100).padStart(2, "0")}`;
const Num = ({ label, value, max, step, onChange }) => <label className="field">{label}<input type="number" min="0" max={max} step={step} value={value} onChange={(e) => onChange(Math.min(max, Math.max(0, +e.target.value || 0)))} /></label>;

export default function Setup({ mk, syms, url, draft: d, set, start, runs, go }) {
  const mine = useMemo(tuned, []), acc = ACCOUNTS.find((a) => a.id === d.acc), funds = new Set(syms.filter((s) => s.kind === "fund").map((s) => s.id)), day = d.kind === "day", rule = ruleById(d.rule);
  const open = syms.filter((s) => sellsFunds(acc, d.home) || s.kind !== "fund"), sym = open.some((s) => s.id === d.sym) ? d.sym : "AAPL", asOf = mk.dates.at(-1), from = nextSession(), ago = onOrAfter(addMonths(asOf, -12));
  const hour = useSessions(url, syms, day ? sym : null, "hour"), five = useSessions(url, syms, day ? sym : null, "five"), bars = hour?.s;
  const min = day ? bars?.[41]?.date ?? ago : 20080102, past = d.when === "past", begin = past ? onOrAfter(Math.min(asOf, Math.max(min, d.date ?? ago))) : from;
  // Settings changed in the other tabs can be brought along.
  const theirs = day ? JSON.stringify(settings(d.rule, mine.day.params)) !== JSON.stringify(settings(d.rule)) : JSON.stringify({ ...mine.cfg, brain: 0, money: 0, cost: 0, count: 0 }) !== JSON.stringify({ ...DEFAULTS, brain: 0, money: 0, cost: 0, count: 0 }), use = d.mine && theirs;
  const money = Math.min(1e7, Math.max(100, d.money || 0));
  const make = (x = {}) => ({ id: "preview", kind: d.kind, money, acc: d.acc, home: acc.dollarsOnly ? "usd" : d.home, own: d.own, slip: d.slip, from: begin, past, stopped: null, cfg: { ...(use ? mine.cfg : DEFAULTS), count: d.count, brain: "rules" }, ...(day && { rule: d.rule, sym, span: "hour", p: settings(d.rule, use ? mine.day.params : null), acct: { ...ACCOUNT, ...(use && { risk: mine.day.acct.risk, side: mine.day.acct.side, trend: mine.day.acct.trend }), mood: d.mood } }), fills: {}, days: {}, ...x });
  const span = (day && five?.s && begin >= five.s[0].date) || !past ? "five" : "hour", ready = !day || bars;
  const year = useMemo(() => (ready ? Object.fromEntries(ACCOUNTS.map((a) => { const r = make({ acc: a.id, home: a.dollarsOnly ? "usd" : d.home, from: ago }); return [a.id, !sellsFunds(a, d.home) && day && funds.has(sym) ? null : calc(mk, r, bars)]; })) : null), [mk, bars, JSON.stringify(make()), ago]);
  // The same account begun on each of the 22 market days from a year ago: how much of the result is just the starting day?
  const luck = useMemo(() => { if (day) return null; const i = mk.dates.findIndex((x) => x >= ago) - 11, s = Array.from({ length: 22 }, (_, k) => calc(mk, make({ from: mk.dates[i + k] })).sum); return { lo: Math.min(...s.map((x) => x.gain)), hi: Math.max(...s.map((x) => x.gain)), won: s.filter((x) => x.gain > x.bench).length }; }, [mk, JSON.stringify(make()), ago]);
  const p = year?.[d.acc], top = (id) => year?.[id]?.sum;
  const label = past ? `Run it from ${fmtDay(begin)}` : `Start on ${weekday(from)}`;
  return <>
    <section className="hero"><div className="split mocked"><div>
      {runs.length > 0 && <button style={{ marginBottom: 18 }} onClick={() => go(runs[0].id)}>← Back to your accounts</button>}
      <h2>Trade with mock money</h2><p>Choose an amount, an account and a strategy. It then trades by itself every market day, with that account's real fees.</p>
      <label className="amount"><span className="eyebrow">Starting money</span><span className="big">$<input inputMode="numeric" aria-label="Starting money in dollars" value={d.money ? d.money.toLocaleString("en-US") : ""} onChange={(e) => set({ money: Math.min(1e7, +e.target.value.replace(/\D/g, "")) })} onBlur={() => set({ money })} /></span></label>
      <div className="row">{[1000, 10000, 50000, 100000].map((v) => <button key={v} aria-pressed={d.money === v} onClick={() => set({ money: v })}>{usd(v)}</button>)}</div>
      <button className="go start" disabled={!ready} onClick={() => start(make({ id: Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), span }))}>{label}</button>
      <p className="dim" style={{ margin: "12px 0 0" }}>{past ? "A rehearsal on past prices. It plays out at once." : `${acc.name}, ${day ? `${rule.name.toLowerCase()} on ${sym}` : `${d.count} companies a month`}. No real money is involved.`}</p>
    </div><div>
      {!p ? <p className="busy">Working out the past year…</p> : <><div className="eyebrow">Had you started a year ago</div><div className="result">{cash(p.sum.gain)} <span className="dim">after {usd(p.sum.costs)} in costs</span></div>
        <LineChart area label="These choices over the past year" x={p.dates} height={230} series={[{ name: "S&P 500 fund", color: "var(--ref)", values: p.bench }, { name: "Mock account", color: "var(--blue)", values: p.value }]} format={axis} formatX={fmtDay} />
        <p className="dim" style={{ margin: "10px 0 0" }}>{p.sum.gain >= p.sum.bench ? `Ahead of the fund's ${cash(p.sum.bench)}. One good year is often luck.` : `The fund made ${cash(p.sum.bench)}, so these choices trailed it.`}{luck && ` The starting day matters a lot: across 22 nearby days the result ran from ${cash(luck.lo)} to ${cash(luck.hi)}, ahead of the fund in ${luck.won}.`}</p></>}
    </div></div></section>

    <section><div className="head"><div><h2>Choose an account</h2><p>Costs are what each one would have charged for this strategy over the past year, slippage included.</p></div>
      <Seg label="Where your money is" value={acc.dollarsOnly ? "usd" : d.home} options={[["usd", "I hold dollars"], ["other", "I hold euros or another currency"]]} onChange={(v) => set({ home: v, ...(v === "other" && acc.dollarsOnly && { acc: "ibkr" }) })} /></div>
      <div className="accounts">{ACCOUNTS.map((a) => { const x = top(a.id); return <button key={a.id} aria-pressed={a.id === d.acc} onClick={() => set({ acc: a.id })}><b>{a.name}</b><span className="dim">{a.plan}</span><span className="says">{a.says}</span><span className="dim">{a.more}</span><span className="cost">{x ? <><b>{usd(x.costs)}</b> <span className="dim">a year, or {((x.costs / money) * 100).toFixed(1)}% of your money</span></> : <span className="dim">{year ? `Doesn't offer ${sym} to most private investors` : "…"}</span>}</span></button>; })}</div>
      {d.acc === "custom" && <div className="filters own"><Num label="Per order, $" value={d.own.order} max={100} step={0.5} onChange={(v) => set({ own: { ...d.own, order: v } })} /><Num label="Per order, % of value" value={d.own.pct} max={5} step={0.05} onChange={(v) => set({ own: { ...d.own, pct: v } })} /><Num label="Currency conversion, %" value={d.own.fx} max={5} step={0.05} onChange={(v) => set({ own: { ...d.own, fx: v } })} />
        <label className="check"><input type="checkbox" checked={d.own.frac} onChange={(e) => set({ own: { ...d.own, frac: e.target.checked } })} />Parts of a share</label><label className="check"><input type="checkbox" checked={d.own.short} onChange={(e) => set({ own: { ...d.own, short: e.target.checked } })} />Can bet on falls</label></div>}
      <p className="dim">Fees were looked up on {CHECKED} for US shares and can change{acc.url && <>: <a href={acc.url} target="_blank" rel="noreferrer">check {acc.name}</a></>}. Taxes, interest on cash and moves in the exchange rate are left out.</p></section>

    <section><h2>Choose a strategy</h2><Seg label="Strategy" value={d.kind} options={[["picks", "Monthly picks"], ["day", "Day trading"]]} onChange={(v) => set({ kind: v, slip: v === "day" ? 3 : 5 })} />
      <div className="two" style={{ marginTop: 20 }}><div>
        {day ? <><Pick label="Rule" value={d.rule} options={RULES.map((r) => [r.id, r.name])} onChange={(v) => set({ rule: v })} /><p className="dim" style={{ marginTop: 10 }}>{rule.what} {!acc.short && !(acc.id === "custom" && d.own.short) && "This account can't bet on falls, so it only takes the buying trades."}</p>
          <Pick label="What to trade" value={sym} options={open.map((s) => [s.id, `${s.id} · ${s.name}`])} onChange={(v) => set({ sym: v })} /></>
          : <><p>Buys S&P 500 companies that are strong over the past year but fell in the last month. It checks the list once a month and trades only what changed.</p><Slider label="Companies to hold" min={5} max={50} step={5} value={d.count} help={`About ${usd(money / d.count)} in each. Fewer means fewer fees and bigger swings`} onChange={(v) => set({ count: v })} /></>}
      </div><div style={{ display: "grid", gap: 16, alignContent: "start" }}>
        {day && <Pick label="When to trade" value={d.mood} options={[["any", "Any day"], ["wild", "Only volatile spells"], ["calm", "Only calm spells"]]} onChange={(v) => set({ mood: v })} />}
        <Slider label="Price slippage" min={0} max={30} value={d.slip} show={(v) => `${(v / 100).toFixed(2)}%`} help="How much worse than the quoted price each order is filled" onChange={(v) => set({ slip: v })} />
        {theirs ? <label className="check"><input type="checkbox" checked={d.mine} onChange={(e) => set({ mine: e.target.checked })} />Use my settings from the {day ? "Day trading" : "Monthly picks"} tab</label> : <p className="dim">Uses the original settings. Change them in the <a href={day ? "#day" : "#invest"}>{day ? "Day trading" : "Monthly picks"} tab</a> and you can bring them here.</p>}
      </div></div></section>

    <section><h2>Choose when it starts</h2><Seg label="Start" value={d.when} options={[["next", "Next market day"], ["past", "A past date"]]} onChange={(v) => set({ when: v })} />
      {past ? <><p style={{ marginTop: 16 }}>A rehearsal: see at once how the account would have done since then.</p><input type="date" aria-label="Start date" value={iso(begin)} min={iso(min)} max={iso(asOf)} onChange={(e) => { const v = +e.target.value.replaceAll("-", ""); if (v >= min) set({ date: v }); }} /></>
        : <p style={{ marginTop: 16 }}>The real test. It starts on {weekday(from)}, on prices nobody has seen yet, and the settings are locked from then on. {day ? "It trades during the day" : "It buys at that day's close"}, and you see the result that evening.</p>}</section>
  </>;
}
