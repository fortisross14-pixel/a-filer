# a-filer

Type a stock ticker, read its 10-K financials. Pulls annual figures
straight from SEC EDGAR's XBRL data, charts multi-year trends, and has
Claude write a plain-English analyst summary.

Live URL once deployed: `https://fortisross14-pixel.github.io/a-filer/`

---

## What's in here

```
a-filer/
├── app/        Vite + React front end (deploys to GitHub Pages)
├── worker/     Cloudflare Worker — proxies SEC EDGAR (adds User-Agent + CORS)
└── .github/    Actions workflow: git push -> Pages deploy
```

EDGAR's API can't be called directly from a browser (no CORS, requires a
User-Agent). The Worker solves that. GitHub Pages is static, so the proxy
has to live somewhere with a server — that's what the Worker is for.

---

## Run it in 3 stages

### Stage 1 — Local, instantly (no accounts, no setup)

```bash
cd app
npm install
npm run dev
```

Open the localhost URL. The app starts in **sample mode** — it ships with
bundled data for AAPL, HCA, and KO so you see the whole thing work
(charts, stats, Claude summary) before configuring anything.

### Stage 2 — Deploy the EDGAR proxy (live data for any ticker)

```bash
cd worker
npm install
npx wrangler login          # opens browser, log into your Cloudflare account
npx wrangler deploy
```

Wrangler prints your Worker URL, something like:
`https://a-filer-edgar-proxy.YOURNAME.workers.dev`

Open `app/src/config.js` and paste it in:

```js
export const WORKER_URL = "https://a-filer-edgar-proxy.YOURNAME.workers.dev";
```

Also open `worker/src/index.js` and change `SEC_USER_AGENT` to include
your real email — SEC asks API users to identify themselves.

Now `npm run dev` again — the mode badge reads `worker` and any ticker in
`src/tickers.js` pulls live 10-K data.

### Stage 3 — Deploy the site to GitHub Pages

```bash
# from the repo root
git init
git remote add origin https://github.com/fortisross14-pixel/a-filer.git
git add .
git commit -m "Initial commit: a-filer 10-K reader"
git branch -M main
git push -u origin main
```

Then on GitHub: **Settings -> Pages -> Source -> GitHub Actions**.

Every `git push` after that rebuilds and redeploys automatically. The
repo URL is the live URL.

---

## Notes

- **Tickers**: `app/src/tickers.js` has ~18 companies built in. EDGAR
  needs a CIK, not a ticker. The Worker also exposes a `/tickers` route
  returning SEC's complete list if you want to support every symbol.
- **The Claude summary**: works as-is inside Claude.ai artifacts. In this
  standalone deploy the API call needs an API key, which must NOT sit in
  client code — route it through the Worker (add a `/summarize` endpoint
  with the key as a Worker secret). Until then the app still works; the
  summary panel just shows a notice.
- **Data caveat**: figures are as-filed XBRL values and can differ from
  press-release "adjusted" numbers. Not investment advice.

## Why two `package.json` files

`app/` and `worker/` are independent projects with different
dependencies (React/Vite vs. Wrangler). They're kept separate so the
Pages build never pulls in Worker tooling and vice versa.
