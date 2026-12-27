import React, { useEffect, useMemo, useState } from "react";
import { planned } from "../engine/mock/run.js";
import { nextSession, dayAfter } from "../engine/mock/calendar.js";
import { toLink } from "../engine/mock/share.js";
import { ruleById } from "../engine/day/strategies.js";
import { LineChart, Tiles, SortTable, Spark } from "../ui.jsx";
import { usd, signed, pct, day as fmtDay } from "../format.js";
import { useResult } from "./useRun.js";
import { cash, money, tone, weekday, ready, clock, axis, shares } from "./words.js";

export const title = (r) => (r.kind === "picks" ? `${r.cfg.count} monthly picks` : `${ruleById(r.rule).name} on ${r.sym}`);

function Card({ mk, syms, url, run, on, go }) {
  const { res } = useResult(mk, syms, url, run), s = res?.sum;
  return <button aria-pressed={on} onClick={() => go(run.id)}><span>{title(run)}</span><b>{!res ? "…" : res.state === "waiting" ? "Waiting" : cash(s.gain)}</b><span className="dim">{!res || res.state === "waiting" ? `${usd(run.money)}, ${res?.t.name ?? ""}` : `${res.t.name}. Fund ${cash(s.bench)}`}</span></button>;
}

function Orders({ res, run }) {
  const [all, setAll] = useState(false), day = run.kind === "day", list = [...res.orders].reverse(), show = all ? list : list.slice(0, 12);
  if (!list.length) return null;
  return <section><h2>Every order</h2><p>{day ? "Each line is a trade, in and out on the same day." : "Newest first. Costs include slippage."}</p>
    <div className="scroll"><table className="orders"><caption className="sr">Orders</caption><thead><tr><th>Order</th><th className="lean">Shares</th><th className={day ? undefined : "lean"}>{day ? "In and out" : "Price"}</th><th className="lean">Value</th><th className={day ? "lean" : undefined}>Costs</th><th>Result</th></tr></thead>
      <tbody>{show.map((o, i) => <tr key={i}><td><b>{day ? (o.side > 0 ? "Bought" : "Bet on a fall") : o.side > 0 ? "Bought" : "Sold"} {o.id}</b> <span className="dim">{fmtDay(o.date)}{day && o.m1 > 1 ? `, ${clock(o.m0)} to ${clock(o.m1)}` : ""}</span><small className="why">{o.why || "On the month's list"}{o.whyOut ? `. ${o.whyOut}` : ""}</small></td>
        <td className="lean">{shares(o.shares)}</td><td className={day ? undefined : "lean"}>${o.price.toFixed(2)}{day && <><br />${o.exit.toFixed(2)}</>}</td><td className="lean">{money(o.value)}</td><td className={day ? "lean" : undefined}>{money(o.fee)}</td><td className={tone(o.gain ?? 0)}>{o.gain == null ? "" : cash(o.gain)}</td></tr>)}</tbody></table></div>
    <p className="dim">{day ? "Times are New York time. The result is after costs." : "The result of a sale is the change in price since it was bought, before costs."}</p>
    {list.length > 12 && <button onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length} orders`}</button>}</section>;
}

function Holdings({ res }) {
  if (!res.holdings.length) return null;
  return <section className="held"><h2>What it holds</h2><SortTable caption="Holdings" rows={res.holdings} initial={{ key: "gain", dir: -1 }} rowKey={(h) => h.id} columns={[
    { key: "id", label: "Share", get: (h) => h.id, show: (h) => <><b>{h.id}</b> <span className="dim">{h.name}</span></> },
    { key: "path", label: "Since it was bought", lean: true, get: (h) => h.gain, show: (h) => (h.path.length > 1 ? <Spark values={h.path} w={96} h={30} /> : "") },
    { key: "n", label: "Shares", lean: true, get: (h) => h.shares, show: (h) => shares(h.shares) },
    { key: "value", label: "Worth", get: (h) => h.value, show: (h) => money(h.value) },
    { key: "gain", label: "Result", get: (h) => h.gain, show: (h) => <span className={tone(h.gain)}>{cash(h.gain)}</span> },
  ]} /><p className="dim">Plus {money(res.cash)} in cash. The result here is the change in price; costs are counted in the total above.</p></section>;
}

/** The list for the next purchase, before it happens. */
function Plan({ mk, run, t }) {
  const list = useMemo(() => planned(mk, run), [mk, run]), final = dayAfter(mk.dates.at(-1)) === run.from;
  if (!list.length) return <section><h2>It would stay in cash</h2><p>The S&P 500 stands below its 200-day average, and your settings say to wait.</p></section>;
  return <section><h2>{final ? `What it will buy on ${weekday(run.from)}` : "What it would buy on today's prices"}</h2><p>{final ? "The list is settled. The price is that day's close." : "The final list is made the evening before it starts."}</p>
    <SortTable caption="Planned purchases" rows={list} initial={{ key: "id", dir: 1 }} rowKey={(x) => x.id} columns={[
      { key: "id", label: "Share", get: (x) => x.id, show: (x) => <><b>{x.id}</b> <span className="dim">{x.name}</span><small className="why">{x.why}</small></> },
      { key: "price", label: "Last price", get: (x) => x.price, show: (x) => `$${x.price.toFixed(2)}` }, { key: "w", label: "Money", get: (x) => x.w, show: (x) => usd(run.money * x.w) },
      { key: "n", label: "Shares", lean: true, get: (x) => (run.money * x.w) / x.price, show: (x) => { const n = (run.money * x.w) / x.price; return t.frac ? shares(n) : Math.floor(n) || "Too dear"; } },
    ]} /></section>;
}

export default function Account({ mk, syms, url, run, runs, go, change, remove }) {
  const { res, error } = useResult(mk, syms, url, run), [sure, setSure] = useState(false), [told, setTold] = useState(null), day = run.kind === "day";
  // Lock what a live account has decided, so later price revisions can't rewrite it.
  useEffect(() => { if (!res || run.past) return; const k = day ? "days" : "fills"; if (Object.keys(res[k]).length > Object.keys(run[k]).length) change(run.id, { [k]: res[k] }); }, [res]);
  const link = `${window.location.origin}${window.location.pathname}#mock=${toLink(run)}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setTold("Copied. Open the link on your other device."); } catch { setTold(link); } };
  const s = res?.sum, waiting = res?.state === "waiting", ended = res?.state === "stopped", next = waiting ? run.from : res?.next, empty = !res || res.value.length < 2, unit = day ? "day" : "month";
  return <>
    <section className="hero">
      <div className="cards">{runs.map((r) => <Card key={r.id} mk={mk} syms={syms} url={url} run={r} on={r.id === run.id} go={go} />)}<button className="add" onClick={() => go(null)}><b>+</b><span>New mock account</span></button></div>
      {error ? <p role="alert">{error}</p> : !res ? <p className="busy">Loading price bars…</p> : <>
        <div className="eyebrow">{title(run)}, {res.t.name}{run.past ? ", rehearsal" : ""}</div>
        <div className="big">{usd(s.end)}</div>
        <p>{waiting ? `Ready. ${day ? "It starts trading" : "It buys its first shares"} on ${weekday(run.from)}, and the result shows here that evening, usually by ${ready(run.from)} your time.`
          : ended && empty ? "Stopped before it traded." : `${cash(s.gain)} (${signed(s.ret)}) since ${fmtDay(run.from)}. The same money in an S&P 500 fund: ${cash(s.bench)}.${ended ? ` Stopped on ${fmtDay(res.dates.at(-1))}.` : ""}`}</p>
        {!empty && <LineChart area label="Value of the mock account" x={res.dates} height={290} series={[{ name: "S&P 500 fund, same account", color: "var(--ref)", values: res.bench }, { name: title(run), color: "var(--blue)", values: res.value }]} format={axis} formatX={fmtDay} />}
        <Tiles items={[
          ...(empty ? [] : [{ label: "Costs so far", value: money(s.costs), note: `Broker ${money(res.costs.broker)}, currency ${money(res.costs.fx)}, slippage ${money(res.costs.slip)}` }, { label: "Without costs", value: cash(s.before), note: "What the choices alone earned" }, { label: "Worst fall", value: pct(s.dd), note: `Over ${res.dates.length - 1} market days` }]),
          ended ? { label: "Status", value: "Stopped", note: "It no longer trades" } : { label: waiting ? "First trade" : day ? "Next session" : "Next review", value: fmtDay(next).replace(/ \d{4}$/, ""), note: day ? `Only trades when its rule says so` : waiting ? "Then once a month" : "Between reviews it holds" },
          ...(empty ? [{ label: "Account", value: res.t.name, note: res.t.says }] : []),
        ]} />
        <div className="row" style={{ margin: "20px 0 0" }}>
          {!run.past && (!ended || run.stopped >= nextSession()) && (run.stopped ? <button onClick={() => change(run.id, { stopped: null })}>Keep it running</button> : <button onClick={() => change(run.id, { stopped: nextSession() })}>{waiting ? "Cancel" : day ? "Stop trading" : "Sell everything and stop"}</button>)}
          <button onClick={copy}>Copy link for another device</button>
          <button onClick={() => (sure ? remove(run.id) : setSure(true))} onBlur={() => setSure(false)}>{sure ? "Really delete it?" : "Delete"}</button></div>
        {run.stopped && !ended && <p style={{ margin: "12px 0 0" }}>It stops on {weekday(run.stopped)}{day ? "." : ", selling at that day's close."}</p>}
        {told && <p role="status" style={{ margin: "12px 0 0", overflowWrap: "anywhere" }}>{told}</p>}
      </>}
    </section>
    {res && <div>
      {res.missing > 0 && <p role="alert" className="notice">{res.missing} market days are missing: 5-minute prices are kept for about 60 market days, so open this page at least every two months.</p>}
      {waiting && !day && <Plan mk={mk} run={run} t={res.t} />}
      {!waiting && !empty && !run.past && res.dates.length < 60 && <p className="dim" style={{ marginTop: 20 }}>After {res.dates.length - 1} {res.dates.length === 2 ? "day" : "days"}, the result is mostly luck. It takes years of monthly picks, or hundreds of day trades, to tell a good strategy from a lucky one.</p>}
      <Holdings res={res} /><Orders res={res} run={run} />
      <section><h2>How it trades</h2><ul className="plain how">
        <li><span>Strategy</span><span>{day ? ruleById(run.rule).name : "Monthly picks"}</span></li>
        <li><span>{day ? "Trades" : "Holds"}</span><span>{day ? run.sym : `${run.cfg.count} companies`}</span></li>
        <li><span>Account</span><span>{res.t.name}, {run.home === "other" ? "money in euros or another currency" : "money in dollars"}</span></li>
        <li><span>Slippage</span><span>{(run.slip / 100).toFixed(2)}% an order</span></li></ul>
        <p className="dim">{day ? `It decides on ${run.span === "five" ? "5-minute" : "hourly"} prices and is out of the market by the close. ` : "It decides on prices up to the evening before and trades at the close. "}These settings are fixed. To try others, open a second account beside this one. Accounts are kept in this browser only.</p></section></div>}
  </>;
}
