import React, { useEffect, useMemo, useState } from "react";
import { RULES, ruleById, defaults } from "../engine/day/strategies.js";
import { ACCOUNT, run, summary } from "../engine/day/sim.js";
import { SPANS, loadIndex, loadSessions } from "./data.js";
import { Tiles, Pick, LineChart, SortTable, Slider, Adjust, Loading } from "../ui.jsx";
import { pct, signed, num, usd, day as fmtDay } from "../format.js";
import { useJob } from "./useJob.js";
import Replay from "./Replay.jsx";
import Calendar from "./Calendar.jsx";
import Tuning from "./Tuning.jsx";
import { toMock } from "../mock/send.js";

const BASE = `${import.meta.env.BASE_URL}data/day/`, KEY = "a-filer:day";
const START = { sym: "SPY", span: "hour", rule: "orb", params: {}, acct: ACCOUNT };
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v?.acct && ruleById(v.rule) ? { ...START, ...v, acct: { ...ACCOUNT, ...v.acct } } : START; } catch { return START; } };
const wide = window.innerWidth > 860;
const bp = (v, d = 1) => `${num(v, d)} bp`;

const Setting = ({ q, value, onChange, note }) => <Slider label={q.label} min={q.min} max={q.max} step={q.step} value={value} onChange={onChange} help={note || q.help}
  show={(v) => (q.show ? q.show(v) : `${num(v, q.step < 0.1 ? 2 : q.step < 1 ? (Number.isInteger(v * 10) ? 1 : 2) : 0)}${q.unit ? ` ${q.unit}` : ""}`)} />;
const ACCT = [
  { id: "money", label: "Starting money", min: 1000, max: 100000, step: 1000, show: usd },
  { id: "risk", label: "Risk per trade", min: 0.25, max: 5, step: 0.25, unit: "%", k: 100, help: "Share of the account lost if a stop is hit" },
  { id: "lev", label: "Largest position", min: 0.5, max: 4, step: 0.5, unit: "× account", help: "Above 1 means borrowing" },
  { id: "cost", label: "Cost per order", min: 0, max: 20, step: 0.5, unit: "bp", help: "Fees, spread and slippage. 1 bp is 0.01%, paid going in and again coming out" },
];

function Symbols({ args, sym, onPick }) {
  const { result, busy, error } = useJob("symbols", args);
  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p className="busy">Trying the same rules everywhere…</p>;
  const top = Math.max(...result.map((r) => Math.abs(r.total)), 0.01), won = result.filter((r) => r.total > 0).length;
  return <div className={busy ? "stale" : ""}><p><b>{won} of {result.length} made money</b> with your current rules. A real effect should show up in most of them, not just the one you tuned.</p>
    <div className="diverge">{result.map((r) => <button key={r.id} aria-pressed={r.id === sym} onClick={() => onPick(r.id)}><span>{r.id} <span className="dim">{r.name}</span></span>
      <span className="axis"><i style={{ [r.total < 0 ? "right" : "left"]: "50%", width: `${(Math.abs(r.total) / top) * 50}%`, background: r.total < 0 ? "var(--red)" : "var(--blue)" }} /></span><span className="n">{signed(r.total)}</span></button>)}</div>
    <p className="dim">Total return after costs. Large companies pay a little more to trade than index funds, and crypto more again. They are large because they did well, which flatters any rule that mostly buys.</p></div>;
}

function Board({ span, onPick }) {
  const { result, busy, error } = useJob("board", { base: BASE, span });
  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p className="busy">Running every strategy on every symbol…</p>;
  const good = result.rows.filter((r) => r.total > 0), sure = result.rows.filter((r) => r.t >= 2.7);
  const cols = [
    { key: "name", label: "Strategy", get: (r) => r.name, show: (r) => <><b>{r.name}</b>{r.label && <span className="dim"> {r.label.toLowerCase()}</span>}</> },
    { key: "per", label: "Return / yr", get: (r) => r.perYear, show: (r) => pct(r.perYear) },
    { key: "dd", label: "Worst drop", get: (r) => r.maxDD, show: (r) => pct(r.maxDD, 0) },
    { key: "edge", label: "Gain per trade", title: "Average move captured before costs", get: (r) => r.edge, show: (r) => bp(r.edge) },
    { key: "won", label: "Profitable in", get: (r) => r.won, show: (r) => `${r.won} of ${r.of}` },
    { key: "t", label: "t-value", title: "Return divided by its uncertainty. About 2.7 is needed here, because many strategies are being compared.", get: (r) => r.t, show: (r) => num(r.t, 1) },
  ];
  return <div className={busy ? "stale" : ""}><p><b>{good.length ? `${good.length} of ${result.rows.length} made money` : "None made money"} after costs</b>{sure.length ? `, ${sure.length} beyond what luck explains.` : ", and none beyond what luck could explain."} Each puts an equal slice in every fund and stock, from {fmtDay(result.from)} to {fmtDay(result.to)}, at its original settings.</p>
    <SortTable caption="All strategies" rows={result.rows} columns={cols} initial={{ key: "per", dir: -1 }} rowKey={(r) => r.key} onSelect={(k) => { const r = result.rows.find((x) => x.key === k); onPick(r.rule, r.mode); }} />
    <p className="dim">Getting in and out costs {bp(result.cost)} on average, so a strategy must gain more than that per trade. Crypto is left out here. Select one to test it.</p></div>;
}

export default function Day() {
  const [cfg, setCfg] = useState(read), [index, setIndex] = useState(null), [loaded, setLoaded] = useState(null), [err, setErr] = useState(null), [date, setDate] = useState(null);
  const set = (x) => setCfg((c) => ({ ...c, ...x })), rule = ruleById(cfg.rule), p = useMemo(() => ({ ...defaults(rule), ...cfg.params[cfg.rule] }), [cfg.params, cfg.rule]), acct = cfg.acct;
  const sym = index?.find((s) => s.id === cfg.sym) ?? index?.[0], span = (rule.intraday && cfg.span === "daily") || (cfg.span === "long" && !sym?.long) ? "hour" : cfg.span;
  useEffect(() => { loadIndex(BASE).then(setIndex, (e) => setErr(e.message)); }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* private mode: nothing to keep */ } }, [cfg]);
  useEffect(() => {
    if (!sym) return;
    let live = true;
    setErr(null);
    loadSessions(BASE, sym, span).then((sessions) => live && setLoaded({ sessions, sym, span }), (e) => live && setErr(e.message));
    return () => { live = false; };
  }, [sym, span]);

  const sessions = loaded?.sessions;
  const test = useMemo(() => {
    if (!sessions) return null;
    const r = run(sessions, rule, p, acct), equity = [acct.money], hold = [];
    r.rets.forEach((x, i) => { equity.push(equity[i] * (1 + x)); hold.push((acct.money * sessions[i].close) / sessions[0].o[0]); });
    return { ...r, equity, hold, s: summary(r.rets, r.trades) };
  }, [sessions, rule, p, acct]);
  const at = useMemo(() => { if (!sessions) return 0; const i = date ? sessions.findLastIndex((s) => s.date <= date) : -1; return i < 0 ? sessions.length - 1 : i; }, [sessions, date]);
  if (err) return <p role="alert">{err}</p>;
  if (!test) return <Loading>Loading price bars…</Loading>;

  const setP = (x) => set({ params: { ...cfg.params, [cfg.rule]: { ...p, ...x } } }), setA = (x) => set({ acct: { ...acct, ...x } });
  const pickSym = (id) => { const s = index.find((q) => q.id === id); set({ sym: id, acct: { ...acct, cost: s.cost } }); };
  const s = test.s, end = test.equity.at(-1), held = test.hold.at(-1), days = sessions.length, thin = Math.max(1, Math.floor(days / 600)), keep = (a) => a.filter((_, i) => i % thin === 0 || i === days - 1);
  const crypto = loaded.sym.kind === "crypto", base = { base: BASE, span, rule: rule.id, p, acct };
  const read1 = !s.trades ? "It never traded. Loosen the settings." : s.total <= 0 ? (s.edge > 0 ? "The rule found small gains, but costs ate them." : "The rule lost even before costs.") : s.t < 2 ? "It made money, but a run this good is common by luck alone." : "Better than luck usually produces. Now check the settings test below.";

  return <div className="bench">
    <section className="hero"><div className="eyebrow">{rule.name} on {loaded.sym.name}, {days.toLocaleString("en-US")} trading days</div>
      <div className="big">{usd(end)}</div><p>{signed(s.total)} from {usd(acct.money)}. {read1} Buying {loaded.sym.id} once and holding it would have left you with {usd(held)}.</p>
      <LineChart area label="Mock account value" height={300} x={keep(sessions.map((q) => q.date))} series={[{ name: `Holding ${loaded.sym.id}`, color: "var(--ref)", values: keep(test.hold) }, { name: rule.name, color: "var(--blue)", values: keep(test.equity.slice(1)) }]} log={days > 1500 && Math.min(...test.equity) > acct.money * 0.02} format={(v) => (v >= 1e4 ? `$${(v / 1000).toFixed(v < 1e5 ? 1 : 0)}k` : usd(v))} formatX={fmtDay} />
      <Tiles items={[
        { label: "Worst drop", value: pct(s.maxDD), note: `${fmtDay(sessions[0].date)} to ${fmtDay(sessions.at(-1).date)}` },
        { label: "Winning trades", value: pct(s.winRate, 0), note: `${s.trades.toLocaleString("en-US")} trades. Average win ${signed(s.avgWin, 2)}, loss ${signed(s.avgLoss, 2)}` },
        { label: "Gain per trade", value: bp(s.edge), note: `Before costs, which take ${bp(acct.cost * 2)}` },
        { label: "t-value", value: num(s.t, 1), note: "Above 2 is hard to get by luck" },
      ]} />{!crypto && <button style={{ marginTop: 20 }} onClick={() => toMock({ kind: "day", rule: rule.id, sym: loaded.sym.id, mood: acct.mood, money: acct.money, slip: Math.round(acct.cost) })}>Try it with mock money</button>}</section>
    <Adjust label="Strategy and settings">
      <Pick label="Strategy" value={rule.id} options={RULES.map((r) => [r.id, r.name])} onChange={(v) => set({ rule: v })} />
      <p className="dim">{rule.what}</p>
      <Pick label="Trade" value={loaded.sym.id} options={index.map((x) => [x.id, `${x.id} · ${x.name}`])} onChange={pickSym} />
      <Pick label="Price history" value={span} options={SPANS.filter(([k]) => (k !== "daily" || !rule.intraday) && (k !== "long" || loaded.sym.long))} onChange={(v) => set({ span: v })} />
      <h3>Strategy settings</h3>
      {rule.params.map((q) => q.options ? <Pick key={q.id} label={q.label} value={p[q.id]} options={q.options} onChange={(v) => setP({ [q.id]: v })} /> : <Setting key={q.id} q={q} value={p[q.id]} note={(span === "hour" || span === "long") && q.unit === "min" && q.id !== "before" && p[q.id] % 60 ? `Hourly bars round this up to ${Math.ceil(p[q.id] / 60) * 60} min` : ""} onChange={(v) => setP({ [q.id]: v })} />)}
      <button onClick={() => { const { [rule.id]: _, ...rest } = cfg.params; set({ params: rest, acct: { ...ACCOUNT, money: acct.money, cost: loaded.sym.cost } }); }}>Back to original settings</button>
      <details open={wide}><summary>When to trade</summary><div>
      <Pick label="Direction" value={acct.side} options={[["both", "Buy and short"], ["long", "Buy only"], ["short", "Short only"]]} onChange={(v) => setA({ side: v })} />
      <Pick label="Long-term trend" value={acct.trend} options={[["any", "Ignore it"], ["with", "Trade only with it"]]} onChange={(v) => setA({ trend: v })} />
      <Pick label="Market mood" value={acct.mood} options={[["any", "Any day"], ["wild", "Only volatile spells"], ["calm", "Only calm spells"]]} onChange={(v) => setA({ mood: v })} />
      </div></details><details open={wide}><summary>Mock account</summary><div>
      {ACCT.map((q) => <Setting key={q.id} q={q} value={+(acct[q.id] * (q.k ?? 1)).toFixed(4)} onChange={(v) => setA({ [q.id]: v / (q.k ?? 1) })} />)}</div></details>
    </Adjust>
    <div className="rest">
      <section><h2>Every day</h2><p>Click a day to see what the strategy did.</p><Calendar sessions={sessions} rets={test.rets} at={at} setAt={(i) => setDate(sessions[i].date)} /></section>
      <section><h2>Relive one day</h2><p>“Surprise me” drops you at the open of a random day. Step forward and decide for yourself before the strategy does.</p>
        <Replay sessions={sessions} at={at} setAt={(i) => setDate(sessions[i].date)} rule={rule} p={p} acct={acct} equity={test.equity} rets={test.rets} name={loaded.sym.id} tag={crypto ? "UTC" : "New York time"} /></section>
      <section><h2>Would better settings have helped?</h2><Tuning args={{ ...base, sym: loaded.sym }} p={p} onPick={setP} /></section>
      <section><h2>The same rules on everything else</h2><Symbols args={{ ...base, scale: acct.cost / loaded.sym.cost }} sym={loaded.sym.id} onPick={pickSym} /></section>
      {span !== "long" && <section><h2>All strategies side by side</h2><Board span={span} onPick={(r, mode) => { set({ rule: r, ...(mode && { params: { ...cfg.params, [r]: { ...defaults(ruleById(r)), ...cfg.params[r], mode } } }) }); window.scrollTo({ top: 0 }); }} /></section>}
    </div>
  </div>;
}
