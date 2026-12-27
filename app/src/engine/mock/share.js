// A mock account as a link, so it can be opened on another device. Everything read back is checked: links can come from anywhere.
import { DEFAULTS } from "../invest/model.js";
import { ACCOUNT } from "../day/sim.js";
import { ruleById } from "../day/strategies.js";
import { ACCOUNTS, OWN } from "./accounts.js";

const n = (v, lo, hi, or) => (typeof v === "number" && v >= lo && v <= hi ? v : or), one = (v, l, or) => (l.includes(v) ? v : or), date = (v) => n(v, 20000101, 21000101, null);
const text = (v) => (typeof v === "string" ? v.slice(0, 160) : ""), sym = (v) => typeof v === "string" && /^[A-Z0-9.\-]{1,12}$/.test(v);
const rows = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([d, l]) => date(+d) && Array.isArray(l) && l.length < 80 && l.every(ok)));
/** Returns a safe account, or null if it isn't one. */
export function cleanRun(x) {
  if (!x || typeof x !== "object" || !/^[a-z0-9]{4,20}$/.test(x.id) || !date(x.from) || !ACCOUNTS.some((a) => a.id === x.acc) || !(x.money >= 100 && x.money <= 1e7)) return null;
  const c = x.cfg ?? {}, a = x.acct ?? {}, o = x.own ?? {}, kind = x.kind === "day" ? "day" : "picks", rule = kind === "day" ? ruleById(x.rule) : null;
  if (kind === "day" && (!rule || !sym(x.sym))) return null;
  return {
    id: x.id, kind, money: x.money, acc: x.acc, home: x.home === "other" ? "other" : "usd", slip: n(x.slip, 0, 100, 5), from: x.from, past: x.past === true, stopped: date(x.stopped),
    own: { order: n(o.order, 0, 100, OWN.order), pct: n(o.pct, 0, 5, 0), fx: n(o.fx, 0, 5, 0), frac: o.frac !== false, short: o.short === true },
    cfg: { brain: "rules", money: x.money, count: Math.round(n(c.count, 1, 50, DEFAULTS.count)), weights: Object.fromEntries(Object.keys(DEFAULTS.weights).map((k) => [k, n(c.weights?.[k], -5, 5, 0)])), sector: n(c.sector, 0, 50, 5), size: one(c.size, ["equal", "calm"], "equal"), brake: one(c.brake, ["on", "off"], "off"), stop: n(c.stop, 0, 90, 0), cost: 0 },
    ...(kind === "day" && { rule: rule.id, sym: x.sym, span: x.span === "five" ? "five" : "hour", p: Object.fromEntries(rule.params.map((q) => [q.id, q.options ? one(x.p?.[q.id], q.options.map((r) => r[0]), q.def) : n(x.p?.[q.id], q.min, q.max, q.def)])), acct: { ...ACCOUNT, risk: n(a.risk, 0.0001, 1, ACCOUNT.risk), side: one(a.side, ["both", "long", "short"], "both"), trend: one(a.trend, ["any", "with"], "any"), mood: one(a.mood, ["any", "wild", "calm"], "any") } }),
    fills: rows(Object.fromEntries(Object.entries(x.fills ?? {}).map(([d, l]) => [d, Array.isArray(l) ? l.map((r) => (Array.isArray(r) ? [r[0], r[1], r[2], text(r[3])] : r)) : l])), (r) => Array.isArray(r) && sym(r[0]) && n(r[1], 0, 1, null) != null && r[2] > 0 && Number.isFinite(r[2])),
    days: rows(Object.fromEntries(Object.entries(x.days ?? {}).map(([d, l]) => [d, Array.isArray(l) ? l.map((r) => (Array.isArray(r) ? [r[0], r[1], r[2], r[3], text(r[4]), text(r[5]), r[6], r[7]] : r)) : l])), (r) => Array.isArray(r) && Math.abs(r[0]) === 1 && n(r[1], 0, 4, null) != null && r[2] > 0 && r[3] > 0 && Number.isFinite(r[2] + r[3]) && n(r[6], 0, 1440, null) != null && n(r[7], 0, 1440, null) != null),
  };
}
export function toLink(run) {
  let s = ""; for (const b of new TextEncoder().encode(JSON.stringify(run))) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export function fromLink(s) {
  try { return cleanRun(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))))); } catch { return null; }
}
