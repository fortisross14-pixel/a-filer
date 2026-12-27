const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) market-research" };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function get(url, as = "text") {
  let err;
  for (let i = 0; i < 4; i++) {
    if (i) await sleep(1500 * 2 ** i);
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) });
      if (res.ok) return as === "buffer" ? Buffer.from(await res.arrayBuffer()) : res[as]();
      err = new Error(`HTTP ${res.status}`);
      if (res.status === 404 || res.status === 403) break;
    } catch (e) { err = e.cause ?? e; }
  }
  throw new Error(`${new URL(url).host}: ${err.message}`);
}
/** Run fn over items, a few at a time. */
export async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()); }));
}
