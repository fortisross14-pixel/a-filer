import React, { useState } from "react";
import { SIGNALS } from "../engine/invest/market.js";
import { useJob } from "../day/useJob.js";
import { useWidth } from "../ui.jsx";
import { signed, num, mon } from "../format.js";

const name = (m) => mon(m * 100 + 1);
const words = (r) => `${SIGNALS.filter((s) => r.weights[s.id]).map((s) => `${s.name.toLowerCase()} ${num(r.weights[s.id], 1).replace(".0", "")}`).join(", ")}; ${r.count} companies`;

/** Each dot is one group of settings: how it did on the chosen months, and on all the months before them. */
function Dots({ r, over, setOver, onPick }) {
  const [ref, W] = useWidth(), H = 340, pad = { l: 58, r: 14, t: 12, b: 44 };
  const span = (k) => { const v = r.rows.map((q) => q[k]).concat(0), a = Math.min(...v), b = Math.max(...v), m = (b - a) * 0.06; return [a - m, b + m]; }, [xa, xb] = span("on"), [ya, yb] = span("before");
  const x = (v) => pad.l + ((v - xa) / (xb - xa)) * (W - pad.l - pad.r), y = (v) => H - pad.b - ((v - ya) / (yb - ya)) * (H - pad.t - pad.b);
  const near = (e) => { const b = e.currentTarget.getBoundingClientRect(), X = e.clientX - b.left, Y = e.clientY - b.top; let best = null, d = 900; for (const q of r.rows) { const k = (x(q.on) - X) ** 2 + (y(q.before) - Y) ** 2; if (k < d) { d = k; best = q; } } return best; };
  const step = (a, b) => [0.01, 0.02, 0.05].find((s) => (b - a) / s < 7) ?? 0.1, ticks = (a, b, s) => Array.from({ length: Math.floor(b / s) - Math.ceil(a / s) + 1 }, (_, i) => (Math.ceil(a / s) + i) * s), ys = (yb - ya) / 0.005 < 8 ? 0.005 : step(ya, yb);
  return <div ref={ref} className="chart"><svg width={W} height={H} role="img" aria-label="Settings on your test months against earlier months" onPointerMove={(e) => setOver(near(e))} onPointerLeave={() => setOver(null)} onClick={(e) => { const q = near(e); if (q) onPick(q); }}>
    {ticks(ya, yb, ys).map((v) => <g key={v}><line className={Math.abs(v) < 1e-9 ? "cross" : "grid"} x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{signed(v)}</text></g>)}
    {ticks(xa, xb, step(xa, xb)).map((v) => <g key={v}>{Math.abs(v) < 1e-9 && <line className="cross" x1={x(v)} x2={x(v)} y1={pad.t} y2={H - pad.b} />}<text x={x(v)} y={H - pad.b + 18} textAnchor="middle">{signed(v, 0)}</text></g>)}
    {r.rows.map((q, i) => <circle key={i} cx={x(q.on)} cy={y(q.before)} r={q === over ? 6 : 4} fill="var(--blue)" fillOpacity={q === over ? 1 : 0.4} />)}
    <circle cx={x(r.best.on)} cy={y(r.best.before)} r="7" fill="var(--orange)" className="dot" /><text x={x(r.best.on) - 12} y={y(r.best.before) - 10} textAnchor="end" className="strong">Best on your months</text>
    <text x={(W + pad.l) / 2} y={H - 6} textAnchor="middle">Lead per month on your test months</text>
  </svg></div>;
}

export default function Tuning({ args, onPick }) {
  const { result: r, busy, error } = useJob("tuneMonths", args), [over, setOver] = useState(null);
  if (error) return <p role="alert">{error}</p>;
  if (!r) return <p className="busy">Trying 300 settings on every month…</p>;
  if (r.earlier < 12) return <p>Your earliest test month leaves too few months before it to check against.</p>;
  const n = r.rows.length, link = Math.abs(r.corr) < 0.2 ? "has almost nothing to do with" : r.corr < 0 ? "tends to be the opposite of" : r.corr < 0.5 ? "says a little about" : "says a fair amount about", q = over ?? r.best;
  return <div className={busy ? "stale" : ""}>
    <p><b>The best of {n} settings led the market by {signed(r.best.on)} a month on your {r.months} test months. On the {r.earlier} months before them, by {signed(r.best.before, 2)}.</b> There it ranked {r.place} of {n}. How a setting did on your months {link} how it did earlier (correlation {num(r.corr)}).</p>
    <p className="dim">Up: lead per month from {name(r.from)} to {name(r.to)}. Settings worth trusting sit high as well as right. Click a dot to use it.</p>
    <Dots r={r} over={over} setOver={setOver} onPick={onPick} />
    <p className="readout">{over ? "" : "Best: "}{words(q)}. {signed(q.on)} on your months, {signed(q.before, 2)} earlier.</p>
    <button onClick={() => onPick(r.best)}>Use the best on your months</button>
  </div>;
}
