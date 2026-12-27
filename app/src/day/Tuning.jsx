import React, { useState } from "react";
import { luckyBest } from "../engine/day/tune.js";
import { heat } from "../ui.jsx";
import { useJob } from "./useJob.js";
import { signed, num, day } from "../format.js";

const show = (param, v) => `${v}${param.unit === "min" ? " min" : ""}`;

function Grid({ g, field, title, p, onPick, setOver }) {
  const top = Math.max(...g.rows.map((r) => Math.abs(r[field])), 1e-6);
  return <div><h3>{title}</h3><div className="scroll"><div className="sweep" style={{ gridTemplateColumns: `44px repeat(${g.xs.length}, minmax(24px, 1fr))` }}>
    {[...g.ys].reverse().map((y) => <React.Fragment key={y}><span>{y}</span>{g.xs.map((x) => {
      const r = g.rows.find((c) => c.x === x && c.y === y), best = r.x === g.best.x && r.y === g.best.y, cur = p[g.a.id] === x && p[g.b.id] === y;
      return <button key={x} className={best ? "best" : ""} aria-pressed={cur} aria-label={`${g.a.label} ${x}, ${g.b.label} ${y}: ${signed(r[field])}`} style={{ background: heat(-r[field] / top) }} onPointerEnter={() => setOver(r)} onFocus={() => setOver(r)} onClick={() => onPick({ [g.a.id]: x, [g.b.id]: y })}>{best ? "★" : ""}</button>;
    })}</React.Fragment>)}
    <span />{g.xs.map((x) => <span key={x} className="cx">{x}</span>)}
  </div></div></div>;
}

export default function Tuning({ args, p, onPick }) {
  const { result: g, busy, error } = useJob("sweep", args), [over, setOver] = useState(null);
  if (error) return <p role="alert">{error}</p>;
  if (!g) return <p className="busy">Trying every combination…</p>;
  const n = g.rows.length, luck = luckyBest(n), at = over && g.rows.find((r) => r.x === over.x && r.y === over.y) ? over : g.best;
  return <div className={busy ? "stale" : ""}>
    <p><b>{g.won} of {n} combinations made money</b> over the whole period. Tuned on days before {day(g.splitDate)}, the best one (★) made {signed(g.best.before)}. On the days after that, it made <b>{signed(g.best.after)}</b>, and {g.better === 0 ? "none" : g.better} of the others did better.</p>
    <p className="readout">{g.a.label} {show(g.a, at.x)}, {g.b.label.toLowerCase()} {show(g.b, at.y)}: {signed(at.before)} before, {signed(at.after)} after</p>
    <div className="two grids" onPointerLeave={() => setOver(null)}><Grid g={g} field="before" title="First 60% of days" p={p} onPick={onPick} setOver={setOver} /><Grid g={g} field="after" title="Last 40% of days" p={p} onPick={onPick} setOver={setOver} /></div>
    <p className="dim">Across: {g.a.label.toLowerCase()} ({g.a.unit}). Up: {g.b.label.toLowerCase()} ({g.b.unit}). Blue made money, red lost it. Click a square to use it. A setting you can trust sits in a blue area in both grids, not alone in one.</p>
    <p><b>Luck check:</b> the best t-value here is {num(g.bestT, 1)}. Trying {n} worthless settings would produce about {num(luck, 1)} by chance{g.bestT <= luck ? ", so this is no evidence of skill." : g.best.after > 0 ? ", so this one is worth a closer look." : ". That beats luck over the whole period, but the tuned setting lost money on the later days, so the pattern may have worn out."}</p>
    <p><b>Re-tuning as you go,</b> always switching to whatever had worked best so far, made {signed(g.wf.total)} from {day(g.wf.from)} on. Leaving your settings alone made {signed(g.wf.own)}.</p>
  </div>;
}
