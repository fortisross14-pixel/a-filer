// Heavy sums happen here so sliders stay smooth. Each job answers with the id it was given.
import { loadIndex, loadSessions } from "./data.js";
import { RULES, ruleById, defaults } from "../engine/day/strategies.js";
import { run, summary, ACCOUNT, tValue } from "../engine/day/sim.js";
import { loadMarket } from "../invest/data.js";
import { monthStarts } from "../engine/invest/market.js";
import { tune, alone, history, lead } from "../engine/invest/model.js";
import { sweep, splitTest, walkForward, total } from "../engine/day/tune.js";

const latest = {};
const breathe = () => new Promise((r) => setTimeout(r));

const jobs = {
  async tuneMonths({ base, months, cfg }) { const mk = await loadMarket(base); return tune(mk, monthStarts(mk.dates), months, cfg); },
  async signals({ base, cfg }) {
    const mk = await loadMarket(base), st = monthStarts(mk.dates), brains = [["ml", "Machine learning, three models averaged"], ["net", "Neural network alone"]];
    return [...alone(mk, st, cfg), ...brains.map(([brain, name]) => { const h = history(mk, st, { ...cfg, brain }); return { id: brain, side: 1, name, ...lead(h, "avg"), spy: lead(h).mean, n: h.length }; })];
  },
  async sweep({ base, sym, span, rule: id, p, acct }) {
    const s = await loadSessions(base, sym, span), rule = ruleById(id), g = sweep(s, rule, p, acct), at = Math.floor(s.length * 0.6);
    const split = splitTest(g.cells, at), wf = walkForward(g.cells), own = run(s, rule, p, acct).rets;
    return {
      a: g.a, b: g.b, xs: g.xs, ys: g.ys, rows: split.rows, best: split.best, better: split.better, splitDate: s[at].date,
      won: g.cells.filter((c) => total(c.rets) > 0).length, bestT: Math.max(...g.cells.map((c) => tValue(c.rets))),
      wf: { from: s[wf.first].date, total: total(wf.rets), own: total(own.slice(wf.first)) },
    };
  },
  async symbols({ base, span, rule: id, p, acct, scale }, alive) {
    const out = [], rule = ruleById(id);
    for (const sym of await loadIndex(base)) {
      if (span === "long" && !sym.long) continue;
      const s = await loadSessions(base, sym, span), r = run(s, rule, p, { ...acct, cost: sym.cost * scale });
      out.push({ id: sym.id, name: sym.name, kind: sym.kind, ...summary(r.rets, r.trades) });
      await breathe();
      if (!alive()) return null;
    }
    return out;
  },
  async board({ base, span }, alive) {
    const syms = (await loadIndex(base)).filter((s) => s.kind !== "crypto"), sets = [], out = [];
    for (const s of syms) sets.push(await loadSessions(base, s, span));
    const dates = [...new Set(sets.flatMap((s) => s.map((d) => d.date)))].sort((a, b) => a - b), at = new Map(dates.map((d, i) => [d, i]));
    for (const rule of RULES) {
      if (rule.intraday && span === "daily") continue;
      const modes = rule.params.find((x) => x.id === "mode")?.options ?? [[null, null]];
      for (const [mode, label] of modes) {
        const p = { ...defaults(rule), ...(mode && { mode }) }, sum = new Array(dates.length).fill(0), n = new Array(dates.length).fill(0);
        let edge = 0, won = 0, trades = 0;
        sets.forEach((s, k) => {
          const r = run(s, rule, p, { ...ACCOUNT, cost: syms[k].cost });
          r.rets.forEach((x, i) => { const j = at.get(s[i].date); sum[j] += x; n[j]++; });
          if (total(r.rets) > 0) won++;
          for (const t of r.trades) { edge += t.gross / t.size; trades++; }
        });
        const rets = sum.map((x, i) => (n[i] ? x / n[i] : 0));
        out.push({ key: rule.id + (mode ?? ""), rule: rule.id, mode, name: rule.name, label, ...summary(rets, []), edge: trades ? (edge / trades) * 1e4 : 0, won, of: sets.length, trades });
        await breathe();
        if (!alive()) return null;
      }
    }
    return { rows: out, from: dates[0], to: dates.at(-1), cost: (2 * syms.reduce((s, x) => s + x.cost, 0)) / syms.length };
  },
};
self.onmessage = async ({ data }) => {
  const { id, job, args } = data;
  latest[job] = id;
  await breathe();
  const alive = () => latest[job] === id;
  if (!alive()) return;
  try { const result = await jobs[job](args, alive); if (alive()) self.postMessage({ id, result }); }
  catch (e) { self.postMessage({ id, error: e.message }); }
};
