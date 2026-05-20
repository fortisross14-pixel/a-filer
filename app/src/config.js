/**
 * a-filer configuration
 * ---------------------
 * ONE thing to edit here after you deploy the Cloudflare Worker.
 *
 * Step 1 (works immediately, no setup): leave WORKER_URL empty.
 *   The app runs on bundled sample data for a handful of companies.
 *
 * Step 2 (live EDGAR data): after `wrangler deploy`, paste your Worker
 *   URL below. The app will then fetch real 10-K data for any ticker.
 *   Example: "https://a-filer-edgar-proxy.yourname.workers.dev"
 *
 * Note on local dev: when running `npm run dev`, the app can also use
 * Vite's built-in /edgar proxy without a Worker — set USE_DEV_PROXY true.
 */

export const WORKER_URL = "https://a-filer-edgar-proxy.fortisross.workers.dev"; // <-- paste your Worker URL here for live data

export const USE_DEV_PROXY = false; // set true only during `npm run dev`

// Resolve which data source to use. Priority: Worker > dev proxy > sample.
export function dataMode() {
  if (WORKER_URL) return "worker";
  if (USE_DEV_PROXY && import.meta.env.DEV) return "devproxy";
  return "sample";
}

export function companyfactsURL(cik) {
  const padded = String(cik).padStart(10, "0");
  if (WORKER_URL) return `${WORKER_URL.replace(/\/$/, "")}/companyfacts/${padded}`;
  return `/edgar/companyfacts/${padded}`; // Vite dev proxy route
}
