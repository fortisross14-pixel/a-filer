import React, { useEffect, useMemo, useState } from "react";
import { SIGNALS, snapshot, monthStarts, dayIndex, monthOf, LOOKBACK } from "../engine/invest/market.js";
import { DEFAULTS, play, luck, history, lead, reasons } from "../engine/invest/model.js";
import { loadMarket } from "./data.js";
import { useJob } from "../day/useJob.js";
import { Tiles, Pick, LineChart, SortTable, Slider, Range, Adjust, Loading, Spark, heat } from "../ui.jsx";
import { pct, signed, num, usd, day as fmtDay, mon } from "../format.js";
import Tuning from "./Tuning.jsx";
import { toMock } from "../mock/send.js";

const BASE = `${import.meta.env.BASE_URL}data/invest/`, KEY = "a-filer:invest", TESTS = [202401, 202501, 202512, 202601, 202612];
const START = { cfg: DEFAULTS, months: TESTS, date: null };
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v?.cfg ? { ...START, ...v, cfg: { ...DEFAULTS, ...v.cfg, weights: { ...DEFAULTS.weights, ...v.cfg.weights } } } : START; } catch { return START; } };
const wide = window.innerWidth > 860, name = (m) => mon(m * 100 + 1), cash = (v) => `${v > 0.5 ? "+" : ""}${usd(v)}`, tone = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
const BRAINS = [["rules", "My signal weights"], ["ml", "Machine learning (3 models)"], ["net", "Neural network alone"]];
const iso = (d) => `${Math.floor(d / 1e4)}-${String(Math.floor(d / 100) % 100).padStart(2, "0")}-${String(d % 100).padStart(2, "0")}`;

/** Year by month: blue beat the market, red trailed it. */
function Months({ rows, tests, here, go }) {
  const [over, setOver] = useState(null), years = [...new Set(rows.map((r) => Math.floor(r.month / 100)))].reverse(), at = new Map(rows.map((r) => [r.month, r]));
  const d = rows.map((r) => Math.abs(r.ret - r.spy)).sort((a, b) => a - b), top = d[Math.floor(d.length * 0.9)] || 0.01, r = over ?? at.get(here);
  return <>
    <p className="readout">{r ? <><b>{name(r.month)}</b>: model {signed(r.ret)}, S&P 500 {signed(r.spy)}</> : "Point at a month to read it."}</p>
    <div className="scroll"><div className="months" onPointerLeave={() => setOver(null)}>
      <span />{["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"].map((m, i) => <span key={i} className="cx">{m}</span>)}<span className="cx">Year</span>
      {years.map((y) => { const own = rows.filter((q) => Math.floor(q.month / 100) === y), grow = (k) => own.reduce((v, q) => v * (1 + q[k]), 1), diff = grow("ret") - grow("spy"); return <React.Fragment key={y}><span>{y}</span>
        {Array.from({ length: 12 }, (_, i) => { const q = at.get(y * 100 + i + 1); return q ? <button key={i} aria-pressed={q.month === here} aria-label={`${name(q.month)}: ${signed(q.ret - q.spy)} against the market`} style={{ background: heat(-Math.max(-1, Math.min(1, (q.ret - q.spy) / top))) }} onPointerEnter={() => setOver(q)} onFocus={() => setOver(q)} onClick={() => { go(q); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{tests.includes(q.month) ? "●" : ""}</button> : <span key={i} />; })}
        <span className="n">{signed(diff, 0)}</span></React.Fragment>; })}
    </div></div>
    <div className="scale"><span>Behind the market</span><i className="r back" /><i className="back" /><span>Ahead</span><span>● your test months</span></div>
  </>;
}

/** The month being played: what was bought, and how far through it we are. */
function useMonth(mk, snap, cfg, seen, setSeen) {
  const res = useMemo(() => play(mk, snap, cfg), [mk, snap, cfg]), days = snap.end - snap.t, [playing, setPlaying] = useState(false), k = Math.min(seen, days), done = k >= days;
  const odds = useMemo(() => (days && !res.cash && res.picks.length ? luck(snap, cfg) : null), [snap, cfg]);
  useEffect(() => setPlaying(false), [snap]);
  useEffect(() => { if (!playing) return; if (done) return setPlaying(false); const t = setTimeout(() => setSeen(k + 1), 220); return () => clearTimeout(t); }, [playing, k]);
  return { res, days, k, done, odds, playing, setPlaying };
}

function Result({ mk, snap, cfg, m, setSeen }) {
  const { res, days, k, done, playing, setPlaying } = m;
  if (!res.picks.length && !res.cash) return <p>The machine-learning picks exist only for whole calendar months. Choose one below, or switch to your own signal weights.</p>;
  const dates = mk.dates.slice(snap.t, snap.end + 1), spy = dates.map((_, i) => cfg.money * Math.exp(mk.spy[snap.t + i] - mk.spy[snap.t])), gain = res.value[k] - cfg.money;
  return <><div className="big">{cash(gain)}</div>
    <p>{!days ? "Bought today, so there is no result yet." : `${signed(gain / cfg.money)} ${done ? `by ${fmtDay(dates.at(-1))}` : `by ${fmtDay(dates[k])}`}. The same money in the S&P 500: ${cash(spy[k] - cfg.money)}.`}</p>
    {res.cash && <p>The safety brake was on: the S&P 500 stood below its 200-day average, so the model stayed in cash.</p>}
    {days > 0 && <><LineChart area label="Value of the money, day by day" x={dates} height={260} series={[{ name: "S&P 500", color: "var(--ref)", values: spy.slice(0, k + 1) }, { name: "Model", color: "var(--blue)", values: res.value.slice(0, k + 1) }]} format={(v, axis) => (axis ? `$${+(v / 1000).toFixed(1)}k` : usd(v))} formatX={fmtDay} />
      <div className="row" style={{ margin: "14px 0 0" }}><button className="go" onClick={() => { if (done) setSeen(0); setPlaying(!playing); }}>{playing ? "Pause" : done ? "Replay the month" : "Run the month"}</button><Range aria-label="Day of the month" min={0} max={days} value={k} onChange={(v) => { setPlaying(false); setSeen(v); }} /></div></>}</>;
}

function Picks({ mk, snap, cfg, m }) {
  const { res, days, k, done, odds } = m;
  if (!res.picks.length) return null;
  const rows = res.picks.map((p) => ({ ...p, g: (p.path[k] ?? 0) - p.put, why: reasons(snap, cfg, p.i).join(", ") }));
  const cols = [
    { key: "id", label: "Share", get: (r) => r.stock.id, show: (r) => <><b>{r.stock.id}</b> <span className="dim">{r.stock.name}</span><small className="why">{r.why}{r.sold && snap.t + k >= r.sold ? `. Stopped out ${fmtDay(mk.dates[r.sold])}` : ""}</small></> },
    ...(days ? [{ key: "path", label: "The month", lean: true, get: (r) => r.g, show: (r) => <Spark values={r.path.slice(0, k + 1)} w={96} h={30} /> }] : []),
    { key: "gain", label: "Profit or loss", get: (r) => r.g, show: (r) => <span className={tone(Math.round(r.g))}>{cash(r.g)}</span> },
    { key: "ret", label: "Return", get: (r) => r.g / (r.put || 1), show: (r) => signed(r.g / (r.put || 1)) },
    { key: "put", label: "Invested", get: (r) => r.put, show: (r) => usd(r.put) },
  ];
  return <section><h2>{days ? `The ${rows.length} companies it bought` : `The ${rows.length} companies it would buy now`}</h2>
    {done && odds != null && <p><b>Skill or luck?</b> These picks beat {pct(odds, 0)} of 2,000 random baskets of {rows.length} companies bought on the same day.</p>}
    <SortTable key={snap.t} caption="What the model bought" rows={rows} columns={cols} initial={{ key: days ? "gain" : "id", dir: days ? -1 : 1 }} rowKey={(r) => r.stock.id} />
    <p className="dim">It chose from {snap.list.length} of the {snap.members} companies in the S&P 500 that evening; the rest have no usable prices. Under each name is what the model saw.</p></section>;
}

function Signals({ cfg }) {
  const { result, busy, error } = useJob("signals", { base: BASE, cfg: { ...cfg, brain: "rules" } });
  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p className="busy">Testing each signal on its own…</p>;
  const flip = { year: "Losers of the past year", quarter: "Losers of the past quarter", month: "Last month's winners", week: "Last week's winners", calm: "Jumpy shares" }, best = Math.max(...result.map((r) => r.t));
  return <div className={busy ? "stale" : ""}><p><b>{best > 2.5 ? "One signal beats what luck explains." : "No signal beats what luck explains."}</b> The best of {result.length} worthless ones would still reach a t-value near 1.7. This uses every month since 2008 with your other settings.</p>
    <SortTable caption="Signals on their own" rows={result} initial={{ key: "lead", dir: -1 }} rowKey={(r) => r.id + r.side} columns={[
      { key: "name", label: "What picks the shares", get: (r) => (r.side > 0 ? r.name : flip[r.id]), show: (r) => (r.side > 0 ? r.name : flip[r.id]) },
      { key: "lead", label: "Lead per month", title: "Against the average company it could have bought", get: (r) => r.mean, show: (r) => signed(r.mean, 2) },
      { key: "won", label: "Months ahead", get: (r) => r.won / r.n, show: (r) => pct(r.won / r.n, 0) },
      { key: "t", label: "t-value", title: "The lead divided by its uncertainty", get: (r) => r.t, show: (r) => num(r.t, 1) },
    ]} /><p className="dim">The lead is against the average company available that month, after costs. Companies that failed are missing before 2012, which flatters jumpy shares and losers most.</p></div>;
}

export default function Invest() {
  const [mk, setMk] = useState(null), [err, setErr] = useState(null);
  useEffect(() => { loadMarket(BASE).then(setMk, (e) => setErr(e.message)); }, []);
  return err ? <section><p role="alert">{err}</p></section> : mk ? <Screen mk={mk} /> : <Loading>Loading 19 years of prices…</Loading>;
}

function Screen({ mk }) {
  const [st, setSt] = useState(read), [seen, setSeen] = useState(1e9), { cfg, months } = st;
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode: nothing to keep */ } }, [st]);
  const set = (x) => setSt((s) => ({ ...s, cfg: { ...s.cfg, ...x } }));
  const starts = useMemo(() => monthStarts(mk.dates), [mk]), rows = useMemo(() => history(mk, starts, cfg), [mk, cfg]);
  const t = useMemo(() => {
    const first = starts[0].t, i = st.date ? dayIndex(mk.dates, st.date) : starts.find((s) => s.month === 202501)?.t ?? first;
    return Math.max(first, Math.min(mk.dates.length - 1, i));
  }, [mk, st.date]);
  const snap = snapshot(mk, t), m = useMonth(mk, snap, cfg, seen, setSeen);
  const go = (i, hide) => { setSt((s) => ({ ...s, date: mk.dates[i] })); setSeen(hide ? 0 : 1e9); }, month = starts.find((s) => s.t === t)?.month, at = starts.findIndex((s) => s.t >= t), rules = cfg.brain === "rules";
  const mine = rows.filter((r) => months.includes(r.month)), avg = (l, k) => l.reduce((s, r) => s + r[k], 0) / (l.length || 1), ahead = (l) => l.filter((r) => r.ret > r.spy).length, first = Math.min(...months), older = rows.filter((r) => r.month < first), all = lead(rows);
  const grow = (k) => rows.reduce((o, r) => [...o, (o.at(-1) ?? 1) * (1 + r[k])], []), g = { ret: grow("ret"), spy: grow("spy") }, yearly = (a) => a.at(-1) ** (12 / a.length) - 1, dd = (a) => { let p = 1, w = 0; for (const v of a) { p = Math.max(p, v); w = Math.min(w, v / p - 1); } return w; };
  const toggle = (m) => setSt((s) => ({ ...s, months: s.months.includes(m) ? (s.months.length > 1 ? s.months.filter((x) => x !== m) : s.months) : [...s.months, m].sort((a, b) => a - b) }));

  return <div className="bench">
    <section className="hero"><h2>Ahead of the market in {ahead(mine)} of your {mine.length} test months{older.length > 11 && ahead(mine) * 2 > mine.length && avg(older, "ret") < avg(older, "spy") ? ", but behind over the years before" : ""}</h2>
      <p>On average {usd(cfg.money)} made {cash(cfg.money * avg(mine, "ret"))} in those months, against {cash(cfg.money * avg(mine, "spy"))} in the S&P 500.{older.length > 11 && ` Going backwards from there, it was ahead in ${ahead(older)} of ${older.length} months and ${avg(older, "ret") >= avg(older, "spy") ? "led" : "trailed"} by ${pct(Math.abs(avg(older, "ret") - avg(older, "spy")), 2)} a month.`}</p>
      <div className="cards">{mine.map((r) => <button key={r.month} aria-pressed={r.month === month} onClick={() => go(r.t)}><span>{name(r.month)}{r.month === monthOf(mk.dates.at(-1)) ? " so far" : ""}</span><b>{cash(cfg.money * r.ret)}</b><span className="dim">Market {cash(cfg.money * r.spy)}</span></button>)}</div>
      <div className="head"><div><div className="eyebrow">{t === mk.dates.length - 1 ? "What it would buy now" : `You are standing on ${fmtDay(mk.dates[t])}`}</div></div>
        <div className="row" style={{ margin: 0 }}><button aria-label="Previous month" disabled={at === 0} onClick={() => go(starts[(at < 0 ? starts.length : at) - 1].t)}>←</button>
          <input type="date" aria-label="Day to invest" value={iso(mk.dates[t])} min={iso(mk.dates[starts[0].t])} max={iso(mk.dates.at(-1))} onChange={(e) => { const v = +e.target.value.replaceAll("-", ""); if (v >= 20000101) go(Math.max(LOOKBACK + 1, dayIndex(mk.dates, v))); }} />
          <button aria-label="Next month" disabled={at < 0} onClick={() => { const n = starts.find((s) => s.t > t); go(n ? n.t : mk.dates.length - 1); }}>→</button>
          <button onClick={() => go(starts[Math.floor(Math.random() * starts.length)].t, true)}>Surprise me</button><button onClick={() => go(mk.dates.length - 1)}>Today</button></div></div>
      <Result mk={mk} snap={snap} cfg={cfg} m={m} setSeen={setSeen} />
      <div className="row" style={{ margin: "18px 0 0", justifyContent: "space-between" }}><p className="dim" style={{ margin: 0 }}>It knows prices up to the evening before, buys at this day's close and sells {snap.end > t ? fmtDay(mk.dates[snap.end]) : "a month later"}.</p><div className="row" style={{ margin: 0 }}>{month && <button onClick={() => toggle(month)}>{months.includes(month) ? "Remove from test months" : "Add to test months"}</button>}{rules && <button onClick={() => toMock({ kind: "picks", count: cfg.count, money: cfg.money, slip: 5 })}>Try it with mock money</button>}</div></div></section>
    <Adjust label="Model and settings">
      <Pick label="Who picks the shares" value={cfg.brain} options={BRAINS} onChange={(v) => set({ brain: v })} />
      <p className="dim">{rules ? "Every company gets a rank on each signal. The weights add them up, and the best totals are bought. Below zero buys the opposite." : "Trained again every January, only on data from before that year. It looks at 42 facts per company, but can't explain a choice. Picks run to December 2026."}</p>
      {rules && SIGNALS.map((s) => <Slider key={s.id} label={s.name} min={-2} max={3} step={0.5} value={cfg.weights[s.id]} show={(v) => num(v, 1)} help={s.help} onChange={(v) => set({ weights: { ...cfg.weights, [s.id]: v } })} />)}
      <Slider label="Companies to buy" min={5} max={50} step={5} value={cfg.count} onChange={(v) => set({ count: v })} />
      <button onClick={() => set({ ...DEFAULTS, brain: cfg.brain, money: cfg.money })}>Back to original settings</button>
      <details open={wide}><summary>Risk and costs</summary><div>
        <Pick label="Safety brake" value={cfg.brake} options={[["off", "Always invested"], ["on", "Cash when the market is weak"]]} onChange={(v) => set({ brake: v })} />
        <Slider label="Stop loss" min={0} max={30} step={5} value={cfg.stop} show={(v) => (v ? `−${v}%` : "Off")} help="Sells a share the day after it falls this far" onChange={(v) => set({ stop: v })} />
        <Pick label="Money per company" value={cfg.size} options={[["equal", "The same for each"], ["calm", "More in calmer shares"]]} onChange={(v) => set({ size: v })} />
        <Slider label="Most from one sector" min={0} max={10} value={cfg.sector} show={(v) => v || "No limit"} onChange={(v) => set({ sector: v })} />
        <Slider label="Money to invest" min={10000} max={500000} step={10000} value={cfg.money} show={usd} onChange={(v) => set({ money: v })} />
        <Slider label="Cost per order" min={0} max={30} step={1} value={cfg.cost} show={(v) => `${(v / 100).toFixed(2)}%`} help="Paid buying and again selling" onChange={(v) => set({ cost: v })} /></div></details>
    </Adjust>
    <div className="rest">
      <Picks mk={mk} snap={snap} cfg={cfg} m={m} />
      <section><h2>Going backwards: every month since {name(rows[0]?.month ?? 200801)}</h2><p>Click a month to stand in it.</p>
        <Months rows={rows} tests={months} here={month} go={(q) => go(q.t)} />
        <Tiles items={[{ label: "Model, per year", value: pct(yearly(g.ret)), note: `Worst fall ${pct(dd(g.ret), 0)}` }, { label: "S&P 500, per year", value: pct(yearly(g.spy)), note: `Worst fall ${pct(dd(g.spy), 0)}` }, { label: "Months ahead", value: pct(ahead(rows) / rows.length, 0), note: `${ahead(rows)} of ${rows.length}` }, { label: "t-value", value: num(all.t, 1), note: "Above 2 is hard to get by luck" }]} />
        <LineChart area log label="Growth of $1" x={rows.map((r) => r.month * 100 + 1)} series={[{ name: "S&P 500", color: "var(--ref)", values: g.spy }, { name: "Model", color: "var(--blue)", values: g.ret }]} format={(v) => `$${+v.toFixed(2)}`} formatX={mon} />
        <p className="dim">Growth of $1, selling everything and buying afresh each month. Falls are measured at month ends. Companies that later failed or were bought are partly missing: from 2024 that makes no measurable difference, from 2012 to 2023 it flatters results by about 1% a year, and before 2012 by nearly 4%.</p></section>
      {rules && <section><h2>Does tuning on your test months work?</h2><Tuning args={{ base: BASE, months, cfg }} onPick={(r) => set({ weights: r.weights, count: r.count })} /></section>}
      <section><h2>Which signals work at all?</h2><Signals cfg={cfg} /></section>
    </div>
  </div>;
}
