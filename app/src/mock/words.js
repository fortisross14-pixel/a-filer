import { usd, day as fmtDay } from "../format.js";
const at = (d) => new Date(Date.UTC(Math.floor(d / 1e4), (Math.floor(d / 100) % 100) - 1, d % 100, 23, 30));
/** Whole dollars for large sums, cents for small ones. */
export const money = (v) => (Math.abs(v) < 100 ? (v < -0.004 ? "−" : "") + `$${Math.abs(v).toFixed(2)}` : usd(v));
export const cash = (v) => `${v > 0.004 ? "+" : ""}${money(v)}`;
export const tone = (v) => (v > 0.004 ? "up" : v < -0.004 ? "down" : "");
export const weekday = (d) => `${new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(at(d))} ${fmtDay(d).replace(/ \d{4}$/, "")}`;
/** Prices are refreshed at 22:40 UTC and the page is rebuilt shortly after. */
export const ready = (d) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(at(d));
export const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
export const axis = (v, tick) => (tick && Math.abs(v) >= 1e4 ? `$${+(v / 1000).toFixed(1)}k` : usd(v));
export const shares = (n) => (Number.isInteger(n) ? n.toLocaleString("en-US") : n < 10 ? n.toFixed(3) : n.toFixed(1));
