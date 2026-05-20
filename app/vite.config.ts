import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves this repo at /a-filer/, so the base path must match.
// Live URL: https://fortisross14-pixel.github.io/a-filer/
export default defineConfig({
  plugins: [react()],
  base: "/a-filer/",
  server: {
    // Local dev convenience: calls to /edgar/* are proxied straight to
    // SEC EDGAR so you can develop without deploying the Worker first.
    // (Production uses the Cloudflare Worker instead — see src/config.js)
    proxy: {
      "/edgar/companyfacts": {
        target: "https://data.sec.gov",
        changeOrigin: true,
        rewrite: (p) =>
          p.replace(/^\/edgar\/companyfacts\/(\d+)/, (_, cik) => {
            const padded = String(cik).padStart(10, "0");
            return `/api/xbrl/companyfacts/CIK${padded}.json`;
          }),
        headers: { "User-Agent": "a-filer dev contact@example.com" },
      },
    },
  },
});
