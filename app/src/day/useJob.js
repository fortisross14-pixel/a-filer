import { useEffect, useRef, useState } from "react";

let worker, next = 1;
const waiting = new Map();
function send(job, args, done) {
  if (!worker) {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
  }
  const id = next++;
  waiting.set(id, done);
  worker.postMessage({ id, job, args });
  return () => waiting.delete(id);
}
/** Runs a worker job whenever args change, after a short pause. Keeps the old result until the new one lands. */
export function useJob(job, args) {
  const [state, set] = useState({ result: null, busy: true, error: null }), key = JSON.stringify(args), cache = useRef(new Map());
  useEffect(() => {
    if (cache.current.has(key)) return set({ result: cache.current.get(key), busy: false, error: null });
    set((s) => ({ ...s, busy: true, error: null }));
    let cancel = () => {};
    const t = setTimeout(() => { cancel = send(job, args, (d) => { if (d.result) cache.current.set(key, d.result); set((s) => ({ result: d.result ?? s.result, busy: false, error: d.error ?? null })); }); }, 250);
    return () => { clearTimeout(t); cancel(); };
  }, [key]);
  return state;
}
