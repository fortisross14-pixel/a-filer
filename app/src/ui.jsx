import React, { useEffect, useRef, useState, useLayoutEffect } from "react";

export function Tiles({ items }) {
  return <dl className="tiles">{items.map((t) => (
    <div key={t.label}><dt>{t.label}</dt><dd>{t.value}</dd>{t.note && <p>{t.note}</p>}</div>
  ))}</dl>;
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
export function LineChart({ x, series, log = false, format, formatX, height = 280, label }) {
  const [ref, W] = useWidth(), [over, setAt] = useState(null), at = over == null ? null : Math.min(over, series[0].values.length - 1);
  const pad = { l: 52, r: 12, t: 10, b: 26 }, f = log ? Math.log10 : (v) => v;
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
      {series.map((s) => <path key={s.name} d={s.values.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join("")} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />)}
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
    <thead><tr>{columns.map((c) => <th key={c.key} title={c.title} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <button onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : typeof c.get(rows[0]) === "string" ? 1 : -1 }))}>{c.label}<span aria-hidden="true">{sort.key === c.key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</span></button></th>)}</tr></thead>
    <tbody>{sorted.map((r) => <tr key={rowKey(r)} className={selected === rowKey(r) ? "on" : ""} onClick={onSelect && (() => onSelect(rowKey(r)))}>
      {columns.map((c, i) => <td key={c.key}>{i === 0 && onSelect ? <button aria-pressed={selected === rowKey(r)}>{c.show(r)}</button> : c.show(r)}</td>)}</tr>)}</tbody>
  </table></div>;
}

const mix = (c, k) => `color-mix(in oklab, var(${c}) ${Math.round(k * 100)}%, var(--mid))`;
export const heat = (v) => (v >= 0 ? mix("--red", Math.min(1, v)) : mix("--blue", Math.min(1, -v)));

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
