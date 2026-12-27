import React, { useEffect, useId, useRef, useState, useLayoutEffect } from "react";

export function Tiles({ items }) {
  return <dl className="tiles">{items.map((t) => (
    <div key={t.label}><dt>{t.label}</dt><dd>{t.value}</dd>{t.note && <p>{t.note}</p>}</div>
  ))}</dl>;
}
/** A few short choices, all visible. */
export function Seg({ label, value, options, onChange }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
export function Range({ value, min, max, onChange, ...rest }) {
  return <input type="range" min={min} max={max} value={value} style={{ "--p": `${((value - min) / (max - min || 1)) * 100}%` }} onChange={(e) => onChange(+e.target.value)} {...rest} />;
}
export function Slider({ label, value, min, max, step = 1, show = (v) => v, help, onChange }) {
  return <label className="slider"><span>{label}<b>{show(value)}</b></span><Range min={min} max={max} step={step} value={value} onChange={onChange} />{help && <small>{help}</small>}</label>;
}
/** Settings: always open beside the results, folded away on a phone. */
export function Adjust({ label, children }) {
  const [open, setOpen] = useState(() => window.innerWidth > 860);
  useEffect(() => { const m = window.matchMedia("(min-width: 861px)"), f = () => setOpen(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return <aside className="panel"><details className="adjust" open={open} onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)}><summary>{label}</summary><div>{children}</div></details></aside>;
}
export const Loading = ({ children }) => <section className="hero loading busy"><p>{children}</p></section>;
/** A small line without axes. Green or red only repeats the signed number printed beside it. */
export function Spark({ values, w = 60, h = 26 }) {
  const k = Math.max(1, Math.floor(values.length / 60)), v = values.filter((_, i) => i % k === 0 || i === values.length - 1), lo = Math.min(...v), hi = Math.max(...v), n = Math.max(1, v.length - 1);
  return <svg className="spark" width={w} height={h} aria-hidden="true"><path d={v.map((q, i) => `${i ? "L" : "M"}${(1 + (i / n) * (w - 2)).toFixed(1)},${(h - 2 - ((q - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join("")} fill="none" stroke={v.at(-1) >= v[0] ? "var(--good)" : "var(--bad)"} strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}
/** Two bars per row on one scale. names: [[label, colour], [label, colour]] */
export function Pairs({ rows, names, format }) {
  const top = Math.max(...rows.flatMap((r) => [Math.abs(r.a), Math.abs(r.b)]), 0.01), bar = (v, c) => <div className="track"><i style={{ width: `${(Math.abs(v) / top) * 100}%`, background: c }} /><span>{format(v)}</span></div>;
  return <div><div className="legend">{names.map(([n, c]) => <span key={n}><i className="sq" style={{ background: c }} />{n}</span>)}</div>
    {rows.map((r) => <div className="pair" key={r.name}><span>{r.name}{r.note && <small>{r.note}</small>}</span><div>{bar(r.a, names[0][1])}{bar(r.b, names[1][1])}</div></div>)}</div>;
}
export function Weights({ rows }) {
  const top = Math.max(...rows.map((r) => Math.abs(r.w)), 0.01);
  return <div className="weights">{rows.map((r) => <div key={r.name}><span>{r.id && <b>{r.id} </b>}<span className={r.id ? "dim" : ""}>{r.name}</span></span><i style={{ width: `${(Math.abs(r.w) / top) * 100}%`, background: r.w < 0 ? "var(--red)" : undefined }} /><span>{(r.w * 100).toFixed(Math.abs(r.w) < 0.0095 ? 1 : 0).replace("-", "−")}%</span></div>)}</div>;
}
export function Pick({ label, value, options, onChange }) {
  return <label className="field">{label}
    <select value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  </label>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function useWidth() {
  const ref = useRef(null), [w, setW] = useState(700);
  useLayoutEffect(() => {
    setW(ref.current.getBoundingClientRect().width || 700); // before the first paint, so nothing jumps
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, w];
}
function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/** series: [{ name, color, values }], x: yyyymmdd dates. */
export function LineChart({ x, series, log = false, format, formatX, height = 280, label, area = false }) {
  const [ref, W] = useWidth(), [over, setAt] = useState(null), at = over == null ? null : Math.min(over, series[0].values.length - 1);
  const wash = useId(), main = series.at(-1), pad = { l: 52, r: 12, t: 10, b: 26 }, f = log ? Math.log10 : (v) => v;
  const all = series.flatMap((s) => s.values);
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!log) { const m = (hi - lo) * 0.08 || 0.1; lo -= m; hi += m; }
  const px = (i) => pad.l + (i / Math.max(1, x.length - 1)) * (W - pad.l - pad.r);
  const py = (v) => height - pad.b - ((f(v) - f(lo)) / (f(hi) - f(lo) || 1)) * (height - pad.t - pad.b);
  let ticks;
  if (log) {
    ticks = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const k of hi / lo < 30 ? [1, 2, 5] : [1]) ticks.push(k * 10 ** e);
    ticks = ticks.filter((v) => v >= lo * 0.999 && v <= hi * 1.001);
  } else ticks = niceTicks(lo, hi);
  const years = x.map((d, i) => [Math.floor(d / 1e4), i]).filter(([y], i, a) => i && a[i - 1][0] !== y);
  const months = x.map((d, i) => [Math.floor(d / 100) % 100, i, Math.floor(d / 1e4)]).filter(([m], i, a) => i && a[i - 1][0] !== m);
  const marks = years.length > 3 ? years : months.map(([m, i, y]) => [m === 1 || months.length > 14 ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1], i]);
  if (months.length < 2) { marks.length = 0; const k = Math.max(1, Math.ceil(x.length / Math.max(2, Math.floor(W / 90)))); x.forEach((d, i) => { if (i % k === 0) marks.push([`${d % 100} ${MONTHS[(Math.floor(d / 100) % 100) - 1]}`, i]); }); }
  const every = Math.max(1, Math.ceil(marks.length / Math.max(2, Math.floor(W / 90))));
  const move = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(x.length - 1, Math.round(((e.clientX - b.left - pad.l) / (W - pad.l - pad.r)) * (x.length - 1)))));
  };
  const key = (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); setAt((a) => Math.max(0, Math.min(x.length - 1, (a ?? x.length - 1) + d))); }
  };
  return <figure className="chart" ref={ref}>
    {series.length > 1 && <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>}
    <svg width={W} height={height} role="img" aria-label={label} tabIndex={0} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
      {ticks.map((v) => <g key={v}><line className="grid" x1={pad.l} x2={W - pad.r} y1={py(v)} y2={py(v)} /><text x={pad.l - 8} y={py(v) + 4} textAnchor="end">{format(v, true)}</text></g>)}
      {marks.filter((_, i) => i % every === 0).map(([y, i]) => <text key={i} x={px(i)} y={height - 6} textAnchor="middle">{y}</text>)}
      {area && main.values.length > 1 && <><defs><linearGradient id={wash} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={main.color} stopOpacity=".28" /><stop offset="1" stopColor={main.color} stopOpacity="0" /></linearGradient></defs><path className="wash" fill={`url(#${wash})`} d={`M${px(0)},${height - pad.b}${main.values.map((v, i) => `L${px(i).toFixed(1)},${py(v).toFixed(1)}`).join("")}L${px(main.values.length - 1)},${height - pad.b}z`} /></>}
      {series.map((s) => <path key={s.name} className="draw" pathLength="1" d={s.values.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join("")} fill="none" stroke={s.color} strokeWidth={s === main ? 2.4 : 1.8} strokeLinejoin="round" />)}
      {at == null && <circle cx={px(main.values.length - 1)} cy={py(main.values.at(-1))} r="4.5" fill={main.color} className="dot" />}
      {at != null && at < x.length && <><line className="cross" x1={px(at)} x2={px(at)} y1={pad.t} y2={height - pad.b} />{series.map((s) => <circle key={s.name} cx={px(at)} cy={py(s.values[at])} r="4" fill={s.color} className="dot" />)}</>}
    </svg>
    {at != null && at < x.length && <div className="tip" style={px(at) > W / 2 ? { right: W - px(at) + 12 } : { left: px(at) + 12 }}>
      <small>{formatX(x[at])}</small>{series.map((s) => <div key={s.name}><i style={{ background: s.color }} /><b>{format(s.values[at])}</b> {s.name}</div>)}
    </div>}
  </figure>;
}

/** columns: [{ key, label, get, show, title }] ; click a heading to sort. */
export function SortTable({ rows, columns, initial, rowKey, selected, onSelect, caption }) {
  const [sort, setSort] = useState(initial);
  const col = columns.find((c) => c.key === sort.key);
  const sorted = [...rows].sort((a, b) => { const x = col.get(a), y = col.get(b); return (typeof x === "string" ? x.localeCompare(y) : (x ?? -Infinity) - (y ?? -Infinity)) * sort.dir; });
  return <div className="scroll"><table><caption className="sr">{caption}</caption>
    <thead><tr>{columns.map((c) => <th key={c.key} className={c.lean ? "lean" : undefined} title={c.title} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <button onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : typeof c.get(rows[0]) === "string" ? 1 : -1 }))}>{c.label}<span aria-hidden="true">{sort.key === c.key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</span></button></th>)}</tr></thead>
    <tbody>{sorted.map((r) => <tr key={rowKey(r)} data-pick={onSelect ? "" : undefined} className={selected === rowKey(r) ? "on" : ""} onClick={onSelect && (() => onSelect(rowKey(r)))}>
      {columns.map((c, i) => <td key={c.key} className={c.lean ? "lean" : undefined}>{i === 0 && onSelect ? <button aria-pressed={selected === rowKey(r)}>{c.show(r)}</button> : c.show(r)}</td>)}</tr>)}</tbody>
  </table></div>;
}

const mix = (c, k) => `color-mix(in oklab, var(${c}) ${Math.round(k * 100)}%, var(--mid))`;
export const heat = (v) => (v >= 0 ? mix("--red", Math.min(1, v)) : mix("--blue", Math.min(1, -v)));

const tint = (v) => { const k = Math.min(1, Math.abs(v)), to = v >= 0 ? "--t-up" : "--t-dn"; return `color-mix(in oklab, rgb(var(${to})) ${Math.round(k * 100)}%, #575b66)`; };
/** Tiles with the figure printed on each, coloured by size of move. */
export function MoveMap({ rows, format }) {
  const top = Math.max(...rows.map((r) => Math.abs(r.v)), 0.001);
  const [ref, W] = useWidth(), most = Math.max(3, Math.floor(W / (W < 600 ? 112 : 132))), cols = Math.ceil(rows.length / Math.ceil(rows.length / most));
  return <div className="map" ref={ref}>{[...rows].sort((a, b) => b.v - a.v).map((r) => <div key={r.name} style={{ background: tint(Math.sign(r.v) * Math.sqrt(Math.abs(r.v) / top)), flexBasis: `calc(${100 / cols}% - 4px)` }}><span>{r.name}</span><b>{format(r.v)}</b></div>)}</div>;
}

export function Heatmap({ ids, names, M }) {
  const [at, setAt] = useState(null);
  return <div>
    <p className="readout" aria-live="polite">{at ? <><b>{M[at[0]][at[1]].toFixed(2).replace("-", "−")}</b> between {names[at[0]]} and {names[at[1]]}</> : "Point at a square to read it."}</p>
    <div className="scroll"><div className="heat" style={{ gridTemplateColumns: `52px repeat(${ids.length}, minmax(26px, 1fr))` }} onPointerLeave={() => setAt(null)}>
      <span />{ids.map((d) => <span key={d} className="hx">{d}</span>)}
      {ids.map((d, i) => <React.Fragment key={d}><span className="hy">{d}</span>{ids.map((e, j) => (
        <button key={e} tabIndex={i === j ? -1 : 0} aria-label={`${d} and ${e}: ${M[i][j].toFixed(2)}`} style={{ background: heat(M[i][j]) }} onPointerEnter={() => setAt([i, j])} onFocus={() => setAt([i, j])} onClick={() => setAt([i, j])} />
      ))}</React.Fragment>)}
    </div></div>
    <div className="scale"><span>−1 opposite</span><i /><span>0 unrelated</span><i className="r" /><span>+1 together</span></div>
  </div>;
}
