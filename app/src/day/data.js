import { buildSessions, toDaily } from "../engine/day/sessions.js";

export const SPANS = [["five", "5-minute bars"], ["hour", "Hourly bars"], ["long", "Hourly bars since 2017"], ["daily", "Daily bars"]];
const SIZE = { five: 5, hour: 60, long: 60, daily: 0 }, files = new Map(), built = new Map();

/** base: folder holding the day files. Shared by the page and its worker. */
export async function loadIndex(base) {
  const r = await fetch(`${base}index.json`);
  if (!r.ok) throw new Error("Intraday data is missing.");
  return r.json();
}
export async function loadSessions(base, sym, span) {
  const key = `${sym.id}|${span}`;
  if (built.has(key)) return built.get(key);
  const name = span === "long" ? `${sym.id}-long` : sym.id;
  if (!files.has(name)) files.set(name, fetch(`${base}${name}.json`).then((r) => { if (!r.ok) throw new Error(`No data for ${sym.id}.`); return r.json(); }));
  let f;
  try { f = await files.get(name); } catch (e) { files.delete(name); throw e; }
  const s = buildSessions(f[span], SIZE[span], f.daily ?? toDaily(f[span]), { crypto: sym.kind === "crypto" });
  built.set(key, s);
  return s;
}
