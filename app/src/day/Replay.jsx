import React, { useEffect, useMemo, useState } from "react";
import { tradeDay } from "../engine/day/sim.js";
import { useWidth, Range } from "../ui.jsx";
import { pct, signed, day as fmtDay, usd } from "../format.js";

export const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const px = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v < 5 ? 4 : 2 });
const cash = (v) => {
  if (Math.abs(v) < 0.005) return "$0";
  const d = Math.abs(v) < 100 ? 2 : 0;
  return `${v > 0 ? "+" : "−"}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};

/** Candles up to bar `seen`, with levels and trades. The scale uses only what is on screen, so it cannot hint at what comes next. */
function Candles({ day, before, res, seen, tag }) {
  const [ref, W] = useWidth(), H = 380, wide = W > 560, pad = { l: 60, r: wide ? 112 : 14, t: 14, b: 24 };
  const bars = [...before.map((b) => ({ ...b, old: true })), ...Array.from({ length: Math.max(0, seen + 1) }, (_, i) => ({ o: day.o[i], h: day.h[i], l: day.l[i], c: day.c[i], i }))];
  if (seen < 0) bars.push({ o: day.o[0], h: day.o[0], l: day.o[0], c: day.o[0], i: 0 });
  const total = before.length + day.n, lines = [...new Map(res.lines.filter((l) => l.i <= seen).map((l) => [l.name, l])).values()];
  const inView = bars.flatMap((b) => [b.h, b.l]), span = Math.max(...inView) - Math.min(...inView) || day.o[0] * 0.01;
  const near = lines.filter((l) => l.y > Math.min(...inView) - span * 0.6 && l.y < Math.max(...inView) + span * 0.6);
  const lo = Math.min(...inView, ...near.map((l) => l.y)) - span * 0.06, hi = Math.max(...inView, ...near.map((l) => l.y)) + span * 0.06;
  const w = (W - pad.l - pad.r) / total, x = (k) => pad.l + (k + 0.5) * w, y = (v) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const at = (i) => x(before.length + i), ticks = [0.1, 0.37, 0.63, 0.9].map((f) => lo + (hi - lo) * f);
  const labels = near.map((l) => ({ ...l, ty: y(l.y) + (wide ? 4 : -5) })).sort((a, b) => a.ty - b.ty);
  for (let i = 1; i < labels.length; i++) labels[i].ty = Math.max(labels[i].ty, labels[i - 1].ty + 14);
  const step = day.size ? Math.max(1, Math.round(day.n / Math.max(3, Math.floor(W / 150))), Math.ceil(46 / w)) : 0, left = !wide && before.length > 5;
  const marks = res.trades.flatMap((t) => [t.i <= seen && { k: t.i, v: t.entry, buy: t.side > 0, word: t.side > 0 ? "Buy" : "Short" }, t.j <= seen && { k: t.j, v: t.exit, buy: t.side < 0, word: t.side > 0 ? "Sell" : "Cover" }]).filter(Boolean);
  return <div ref={ref} className="candles"><svg width={W} height={H} role="img" aria-label={`Price chart for ${fmtDay(day.date)}`}>
    {ticks.map((v) => <g key={v}><line className="grid" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{px(v)}</text></g>)}
    {before.length > 0 && <line className="cross" x1={pad.l + before.length * w} x2={pad.l + before.length * w} y1={pad.t} y2={H - pad.b} />}
    {bars.map((b, k) => { const up = b.c >= b.o, c = up ? "var(--blue)" : "var(--red)"; return <g key={k} opacity={b.old ? 0.35 : 1}><line x1={x(k)} x2={x(k)} y1={y(b.h)} y2={y(b.l)} stroke={c} /><rect x={x(k) - Math.max(1, w * 0.36)} width={Math.max(2, w * 0.72)} y={y(Math.max(b.o, b.c))} height={Math.max(1, Math.abs(y(b.o) - y(b.c)))} fill={up ? "var(--bg)" : c} stroke={c} /></g>; })}
    {near.map((l) => <line key={l.name} x1={at(0) - w / 2} x2={W - pad.r} y1={y(l.y)} y2={y(l.y)} className="level" />)}
    {labels.map((l) => <text key={l.name} x={left ? at(0) - w / 2 - 6 : W - pad.r + (wide ? 6 : 0)} y={left ? l.ty + 9 : l.ty} textAnchor={wide ? "start" : "end"} className="lab">{l.name}</text>)}
    {res.trades.filter((t) => t.i <= seen).map((t, k) => { const j = Math.min(t.j, seen); return <line key={k} x1={at(t.i)} y1={y(t.entry)} x2={at(j)} y2={y(t.j <= seen ? t.exit : day.c[j])} className="trade" />; })}
    {marks.map((m, k) => { const X = at(m.k), Y = y(m.v), d = m.buy ? 1 : -1, end = X > W - pad.r - 40; return <g key={k}><path d={`M${X},${Y} l-6,${d * 10} l12,0 z`} className="mark" /><text x={X + (end ? -9 : 9)} y={Y + d * 13 + 3} textAnchor={end ? "end" : "start"} className="word">{m.word}</text></g>; })}
    {step > 0 && Array.from({ length: Math.ceil(day.n / step) }, (_, k) => k * step).map((i) => <text key={i} x={at(i)} y={H - 6} textAnchor="middle">{clock(day.t[i])}</text>)}
    {!day.size && <text x={W - pad.r} y={H - 6} textAnchor="end">{fmtDay(day.date)}</text>}
  </svg><p className="dim">{day.size ? `Times are ${tag}. ` : ""}Hollow blue bars rose, filled red bars fell.{before.length ? " Faded bars are earlier days." : ""}</p></div>;
}

function story(day, res, money, seen) {
  const g = day.o[0] / day.prevClose - 1, when = (i, w) => (!day.size ? (w === "close" ? "Close" : w === "open" ? "Open" : "During the day") : w === "open" ? clock(day.t[i]) : w === "close" ? clock(day.end) : `${clock(day.t[i])}–${clock(Math.min(day.end, day.t[i] + day.size))}`);
  const list = [{ i: -1, t: "Before the open", text: `Opens at ${px(day.o[0])}, ${Math.abs(g) < 0.0005 ? "level with" : `${pct(Math.abs(g), 2)} ${g > 0 ? "above" : "below"}`} yesterday's close. Yesterday it moved ${signed(day.prevMove, 2)}. A normal day covers ${pct(day.atr)}${day.wild == null ? "" : day.wild ? ", wider than usual this year" : ", narrower than usual this year"}.${day.above == null ? "" : ` Long-term trend: ${day.above ? "up" : "down"}.`}` }];
  if (res.idle) list.push({ i: -1, t: "", text: "Your volatility filter skips this day." });
  for (const t of res.trades) {
    const now = money * t.eqIn, size = t.size * now;
    list.push({ i: t.i, t: when(t.i, t.whenIn), text: `${t.side > 0 ? "Bought" : "Sold short"} ${usd(size)} at ${px(t.entry)}. ${t.why}.${t.stop ? ` Stop at ${px(t.stop)}.` : ""}${t.target ? ` Target ${px(t.target)}.` : ""}` });
    list.push({ i: t.j, t: when(t.j, t.whenOut), text: `Closed at ${px(t.exit)}. ${t.whyOut}.`, pnl: now * t.ret });
  }
  if (!res.trades.length && !res.idle && seen >= day.n - 1) list.push({ i: day.n - 1, t: "Close", text: "No trade today: the conditions were never met." });
  return list.filter((e) => e.i <= seen);
}

export default function Replay({ sessions, at, setAt, rule, p, acct, equity, rets, tag, name }) {
  const day = sessions[at], [seen, setSeen] = useState(day.n - 1), [playing, setPlaying] = useState(false), blind = React.useRef(false);
  const res = useMemo(() => tradeDay(day, sessions.slice(Math.max(0, at - 40), at), rule, p, acct, true), [day, rule, p, acct]);
  const before = useMemo(() => {
    const flat = [], days = day.size === 5 ? 0 : day.size ? 1 : 30;
    for (const s of sessions.slice(Math.max(0, at - days), at)) for (let i = 0; i < s.n; i++) flat.push({ o: s.o[i], h: s.h[i], l: s.l[i], c: s.c[i] });
    return flat.slice(-24);
  }, [day]);
  useEffect(() => { setSeen(blind.current ? -1 : day.n - 1); setPlaying(false); blind.current = false; }, [day]);
  useEffect(() => {
    if (!playing) return;
    if (seen >= day.n - 1) return setPlaying(false);
    const t = setTimeout(() => setSeen((s) => s + 1), day.n > 100 ? 60 : day.n > 20 ? 140 : 600);
    return () => clearTimeout(t);
  }, [playing, seen]);

  const money = equity[at], live = seen < 0 ? 0 : res.path[seen] - 1, over = seen >= day.n - 1, rank = (dir) => rets.reduce((b, r, i) => ((r - rets[b]) * dir > 0 ? i : b), 0);
  const go = (i, hide) => { blind.current = !!hide; if (i === at) setSeen(hide ? -1 : day.n - 1); setAt(i); };
  return <>
    <div className="row"><button onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous day">←</button><b className="when">{fmtDay(day.date)}</b><button onClick={() => go(at + 1)} disabled={at === sessions.length - 1} aria-label="Next day">→</button>
      <button onClick={() => go(Math.floor(Math.random() * sessions.length), true)}>Surprise me</button><button onClick={() => go(rank(1))}>Best day</button><button onClick={() => go(rank(-1))}>Worst day</button></div>
    <div className="result"><span className={live > 0 ? "up" : live < 0 ? "down" : ""}>{cash(money * live)}</span> <span className="dim">{signed(live, 2)} {over ? "on the day" : "so far"}, starting from {usd(money)} in {name}</span></div>
    <Candles day={day} before={before} res={res} seen={seen} tag={tag} />
    <div className="row"><button onClick={() => { if (over) setSeen(-1); setPlaying(!playing); }}>{playing ? "Pause" : over ? "Replay the day" : "Play"}</button>
      <button onClick={() => { setPlaying(false); setSeen(Math.min(day.n - 1, seen + 1)); }} disabled={over}>Next bar</button>
      <Range aria-label="Time of day" min={-1} max={day.n - 1} value={seen} onChange={(v) => { setPlaying(false); setSeen(v); }} /></div>
    <ol className="log">{story(day, res, money, seen).map((e, k) => <li key={k}><span>{e.t}</span><p>{e.text}{e.pnl != null && <b className={e.pnl > 0 ? "up" : "down"}> {cash(e.pnl)}</b>}</p></li>)}</ol>
  </>;
}
