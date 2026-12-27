import { useEffect, useMemo, useState } from "react";
import { terms } from "../engine/mock/accounts.js";
import { runPicks, runDay, totals } from "../engine/mock/run.js";
import { ruleById } from "../engine/day/strategies.js";
import { loadSessions } from "../day/data.js";

export const termsOf = (mk, r) => terms(r.acc, r.home, r.own, mk.eurusd);
export function calc(mk, r, sessions) {
  const t = termsOf(mk, r), res = r.kind === "picks" ? runPicks(mk, r, t) : runDay(mk, sessions, r, t, ruleById(r.rule), r.p);
  return { ...res, t, sum: totals(res, r.money) };
}
/** Price bars for one share or fund. Null while loading, and straight away when none are needed. */
export function useSessions(url, syms, id, span) {
  const [got, set] = useState(null), key = id && `${id}|${span}`;
  useEffect(() => { if (!id) return; let live = true; loadSessions(url, syms.find((s) => s.id === id) ?? { id }, span).then((s) => live && set({ key, s }), (e) => live && set({ key, error: e.message })); return () => { live = false; }; }, [key]);
  return got?.key === key ? got : null;
}
export function useResult(mk, syms, url, run) {
  const day = run.kind === "day", got = useSessions(url, syms, day ? run.sym : null, run.span), ready = !day || got?.s;
  const res = useMemo(() => (ready ? calc(mk, run, got?.s) : null), [mk, run, ready, got]);
  return { res, error: got?.error };
}
