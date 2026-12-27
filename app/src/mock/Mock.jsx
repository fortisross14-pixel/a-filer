import React, { useEffect, useState } from "react";
import { DEFAULTS } from "../engine/invest/model.js";
import { ACCOUNT } from "../engine/day/sim.js";
import { ruleById, defaults } from "../engine/day/strategies.js";
import { OWN } from "../engine/mock/accounts.js";
import { cleanRun, fromLink } from "../engine/mock/share.js";
import { loadMarket } from "../invest/data.js";
import { loadIndex } from "../day/data.js";
import { Loading } from "../ui.jsx";
import Setup from "./Setup.jsx";
import Account from "./Account.jsx";

const KEY = "a-filer:mock", url = (d) => `${import.meta.env.BASE_URL}data/${d}/`;
const kept = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const DRAFT = { money: 10000, home: "usd", acc: "ibkr", own: OWN, kind: "picks", count: DEFAULTS.count, mine: false, rule: "after", sym: "SPY", mood: "wild", slip: 5, when: "next", date: null };
function read() {
  const v = kept(KEY) ?? {}, runs = (Array.isArray(v.runs) ? v.runs : []).map(cleanRun).filter(Boolean), sent = window.location.hash.startsWith("#mock=") ? fromLink(window.location.hash.slice(6)) : null;
  if (sent && !runs.some((r) => r.id === sent.id)) runs.unshift(sent);
  return { runs, open: sent?.id ?? (v.open === null || runs.some((r) => r.id === v.open) ? v.open : runs[0]?.id ?? null), draft: { ...DRAFT, ...v.draft, own: { ...OWN, ...v.draft?.own } }, broken: window.location.hash.startsWith("#mock=") && !sent };
}
/** What the other two tabs are set to, for people who tuned something there. */
export function tuned() {
  const i = kept("a-filer:invest")?.cfg, d = kept("a-filer:day");
  return { cfg: { ...DEFAULTS, ...i, weights: { ...DEFAULTS.weights, ...i?.weights } }, day: { params: d?.params ?? {}, acct: { ...ACCOUNT, ...d?.acct } } };
}
export const settings = (rule, params) => ({ ...defaults(ruleById(rule)), ...params?.[rule] });

export default function Mock() {
  const [mk, setMk] = useState(null), [syms, setSyms] = useState(null), [err, setErr] = useState(null), [st, setSt] = useState(read), [saves, setSaves] = useState(true);
  useEffect(() => { Promise.all([loadMarket(url("invest")).then(setMk), loadIndex(url("day")).then((l) => setSyms(l.filter((s) => s.kind !== "crypto")))]).catch((e) => setErr(e.message)); if (window.location.hash.startsWith("#mock=")) window.history.replaceState(null, "", "#mock"); }, []);
  useEffect(() => { try { const { broken, ...keep } = st; localStorage.setItem(KEY, JSON.stringify(keep)); setSaves(true); } catch { setSaves(false); } }, [st]);
  if (err) return <section><p role="alert">{err}</p></section>;
  if (!mk || !syms) return <Loading>Opening the mock accounts…</Loading>;
  const run = st.runs.find((r) => r.id === st.open), change = (id, x) => setSt((s) => ({ ...s, runs: s.runs.map((r) => (r.id === id ? { ...r, ...x } : r)) }));
  const go = (id) => { setSt((s) => ({ ...s, open: id })); window.scrollTo({ top: 0 }); };
  const note = !saves ? "This browser isn't saving anything, so mock accounts will be gone when you close the page. Private windows often do this." : st.broken ? "That link doesn't hold a mock account. It may have been cut short." : null;
  return <>{note && <p role="alert" className="notice">{note}</p>}
    {run ? <Account key={run.id} mk={mk} syms={syms} url={url("day")} run={run} runs={st.runs} go={go} change={change} remove={(id) => setSt((s) => { const runs = s.runs.filter((r) => r.id !== id); return { ...s, runs, open: runs[0]?.id ?? null }; })} />
      : <Setup mk={mk} syms={syms} url={url("day")} draft={st.draft} runs={st.runs} go={go} set={(x) => setSt((s) => ({ ...s, draft: { ...s.draft, ...x } }))} start={(r) => { setSt((s) => ({ ...s, runs: [r, ...s.runs], open: r.id })); window.scrollTo({ top: 0 }); }} />}</>;
}
