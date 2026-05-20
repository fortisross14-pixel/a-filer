/**
 * a-filer — EDGAR proxy Worker
 * --------------------------------
 * SEC EDGAR's API requires a descriptive User-Agent header and does not
 * send CORS headers, so a browser cannot call it directly. This Worker
 * sits in front of EDGAR: it adds the required header and returns the
 * JSON with permissive CORS so the static GitHub Pages app can use it.
 *
 * Usage from the app:
 *   GET https://<your-worker>.workers.dev/companyfacts/0000320193
 *   GET https://<your-worker>.workers.dev/tickers
 */

// SEC asks that the User-Agent identify you. Replace the email below
// with your own — it's a courtesy/contact requirement, not a secret.
const SEC_USER_AGENT = "fortis.ross14@gmail.com";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+/, ""); // strip leading slash

    let target;
    if (path.startsWith("companyfacts/")) {
      const cik = path.slice("companyfacts/".length).padStart(10, "0");
      target = `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`;
    } else if (path === "tickers") {
      target = "https://www.sec.gov/files/company_tickers.json";
    } else {
      return json({ error: "Unknown route. Use /companyfacts/<cik> or /tickers" }, 404);
    }

    try {
      const res = await fetch(target, {
        headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
        // cache EDGAR responses at the edge for an hour
        cf: { cacheTtl: 3600, cacheEverything: true },
      });
      if (!res.ok) {
        return json({ error: `EDGAR responded ${res.status}` }, res.status);
      }
      const body = await res.text();
      return new Response(body, {
        headers: { "Content-Type": "application/json", ...CORS },
      });
    } catch (e) {
      return json({ error: `Proxy fetch failed: ${e.message}` }, 502);
    }
  },
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}
