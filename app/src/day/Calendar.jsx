import React, { useEffect, useRef, useState } from "react";
import { heat } from "../ui.jsx";
import { day as fmtDay, signed } from "../format.js";

const dow = (d) => (new Date(Date.UTC(Math.floor(d / 1e4), (Math.floor(d / 100) % 100) - 1, d % 100)).getUTCDay() + 6) % 7;
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** One square per day for a year: blue made money, red lost it. */
export default function Calendar({ sessions, rets, at, setAt }) {
  const years = [...new Set(sessions.map((s) => Math.floor(s.date / 1e4)))], here = Math.floor(sessions[at].date / 1e4);
  const [over, setOver] = useState(null), pick = (y) => setAt(sessions.findIndex((s) => Math.floor(s.date / 1e4) === y));
  const rows = sessions.some((s) => dow(s.date) > 4) ? 7 : 5, sorted = rets.map(Math.abs).filter(Boolean).sort((a, b) => a - b), top = sorted[Math.floor(sorted.length * 0.9)] || 0.01;
  const jan1 = dow(here * 1e4 + 101), cells = sessions.map((s, i) => ({ s, i })).filter(({ s }) => Math.floor(s.date / 1e4) === here).map(({ s, i }) => {
    const n = Math.round((Date.UTC(here, (Math.floor(s.date / 100) % 100) - 1, s.date % 100) - Date.UTC(here, 0, 1)) / 864e5);
    return { i, date: s.date, r: rets[i], col: Math.floor((n + jan1) / 7), row: dow(s.date) };
  });
  const first = cells[0].col, sum = cells.reduce((v, c) => v * (1 + c.r), 1) - 1, shown = over ?? cells.find((c) => c.i === at);
  const box = useRef(null), mine = cells.find((c) => c.i === at);
  useEffect(() => {
    const e = box.current, x = 33 + ((mine.col - first) * (e.scrollWidth - 40)) / (cells.at(-1).col - first + 1);
    if (x < e.scrollLeft || x > e.scrollLeft + e.clientWidth - 30) e.scrollLeft = x - e.clientWidth / 2;
  }, [at, sessions]);
  return <>
    <div className="row">{years.length > 1 && <><button onClick={() => pick(here - 1)} disabled={here === years[0]} aria-label="Previous year">←</button><b className="when">{here}</b><button onClick={() => pick(here + 1)} disabled={here === years.at(-1)} aria-label="Next year">→</button></>}
      <span>{signed(sum)} for the year</span><span className="dim">{shown && `${fmtDay(shown.date)}: ${shown.r ? signed(shown.r, 2) : "no gain or loss"}`}</span></div>
    <div className="scroll" ref={box}><div className="cal" style={{ gridTemplateRows: `16px repeat(${rows}, 15px)` }} onPointerLeave={() => setOver(null)}>
      {NAMES.slice(0, rows).map((n, k) => <span key={n} style={{ gridRow: k + 2, gridColumn: 1 }}>{k % 2 ? "" : n}</span>)}
      {MON.map((m, k) => { const c = cells.find((x) => Math.floor(x.date / 100) % 100 === k + 1); return c && <span key={m} style={{ gridRow: 1, gridColumn: `${c.col - first + 2} / span 4` }}>{m}</span>; })}
      {cells.map((c) => <button key={c.i} aria-label={`${fmtDay(c.date)}: ${signed(c.r, 2)}`} aria-pressed={c.i === at} style={{ gridRow: c.row + 2, gridColumn: c.col - first + 2, background: heat(-Math.max(-1, Math.min(1, c.r / top))) }} onPointerEnter={() => setOver(c)} onFocus={() => setOver(c)} onClick={() => setAt(c.i)} />)}
    </div></div>
    <div className="scale"><span>Loss</span><i className="r back" /><span>None</span><i className="back" /><span>Profit</span></div>
  </>;
}
