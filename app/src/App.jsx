import React, { useState, useRef } from "react";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, CartesianGrid,
} from "recharts";
import { TICKER_CIK } from "./tickers.js";
import { SAMPLE_DATA } from "./sampleData.js";
import { dataMode, companyfactsURL } from "./config.js";

/* ------------------------------------------------------------------ *
 * a-filer — type a ticker, read its 10-K financials.
 * Data source resolves automatically: Cloudflare Worker (live EDGAR)
 * > Vite dev proxy > bundled sample data.
 * ------------------------------------------------------------------ */

const CONCEPTS = [
  { tag: "Revenues", label: "Revenue", group: "income", alt: ["RevenueFromContractWithCustomerExcludingAssessedTax"] },
  { tag: "NetIncomeLoss", label: "Net Income", group: "income" },
  { tag: "GrossProfit", label: "Gross Profit", group: "income" },
  { tag: "OperatingIncomeLoss", label: "Operating Income", group: "income" },
  { tag: "Assets", label: "Total Assets", group: "balance" },
  { tag: "Liabilities", label: "Total Liabilities", group: "balance" },
  { tag: "StockholdersEquity", label: "Shareholder Equity", group: "balance" },
  { tag: "NetCashProvidedByUsedInOperatingActivities", label: "Operating Cash Flow", group: "cash" },
];

const fmtUSD = (n) => {
  if (n == null || isNaN(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${n.toLocaleString()}`;
};

const MODE = dataMode();

export default function App() {
  const [ticker, setTicker] = useState("");
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [company, setCompany] = useState("");
  const [series, setSeries] = useState({});
  const [summary, setSummary] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const inputRef = useRef(null);

  function extractAnnual(facts, tag, altTags = []) {
    for (const t of [tag, ...altTags]) {
      const node = facts?.facts?.["us-gaap"]?.[t];
      if (!node?.units?.USD) continue;
      const annual = {};
      for (const row of node.units.USD) {
        if (row.form !== "10-K" || !row.frame || row.fp !== "FY") continue;
        const m = String(row.frame).match(/CY(\d{4})/);
        if (!m) continue;
        annual[m[1]] = row.val;
      }
      const years = Object.keys(annual).sort();
      if (years.length) return years.slice(-5).map((y) => ({ year: y, value: annual[y] }));
    }
    return [];
  }

  async function lookup() {
    const sym = ticker.trim().toUpperCase();
    if (!sym) return;
    setStatus("loading");
    setErrorMsg("");
    setSummary("");
    setSeries({});

    // --- sample-data mode: no network, instant ---
    if (MODE === "sample") {
      const s = SAMPLE_DATA[sym];
      if (!s) {
        setStatus("error");
        setErrorMsg(
          `Sample mode is on (no Worker URL set in config.js). Bundled sample ` +
            `companies: ${Object.keys(SAMPLE_DATA).join(", ")}. Deploy the Worker ` +
            `and paste its URL into config.js for live data on any ticker.`
        );
        return;
      }
      setCompany(s.entityName);
      setSeries(s.series);
      setStatus("ready");
      generateSummary(s.entityName, s.series);
      return;
    }

    // --- live mode: Worker or dev proxy ---
    const cik = TICKER_CIK[sym];
    if (!cik) {
      setStatus("error");
      setErrorMsg(
        `"${sym}" isn't in the built-in ticker map. Add it to src/tickers.js, ` +
          `or wire up the Worker's /tickers route for the full SEC list.`
      );
      return;
    }
    try {
      const res = await fetch(companyfactsURL(cik));
      if (!res.ok) throw new Error(`Data source responded ${res.status}`);
      const facts = await res.json();
      setCompany(facts.entityName || sym);
      const out = {};
      for (const c of CONCEPTS) out[c.tag] = extractAnnual(facts, c.tag, c.alt || []);
      if (!Object.values(out).some((a) => a.length))
        throw new Error("No annual XBRL data found.");
      setSeries(out);
      setStatus("ready");
      generateSummary(facts.entityName || sym, out);
    } catch (e) {
      setStatus("error");
      setErrorMsg(`Couldn't load data (${e.message}).`);
    }
  }

  async function generateSummary(name, data) {
    setSummaryLoading(true);
    try {
      const compact = {};
      for (const c of CONCEPTS)
        if (data[c.tag]?.length)
          compact[c.label] = data[c.tag].map((d) => `${d.year}: ${d.value}`);
      const prompt =
        `You are a financial analyst. Multi-year figures (USD) for ${name} ` +
        `from SEC 10-K filings:\n\n${JSON.stringify(compact, null, 2)}\n\n` +
        `Write a concise 3-4 sentence plain-English read of the financial ` +
        `trajectory: growth, profitability trend, balance-sheet health. ` +
        `No bullet points, no preamble.`;
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const j = await res.json();
      const text = j.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      setSummary(text || "No summary returned.");
    } catch (e) {
      setSummary(`Summary unavailable (${e.message}). The Claude API call works inside Claude.ai artifacts; in a standalone deploy you'd add your own API key server-side.`);
    } finally {
      setSummaryLoading(false);
    }
  }

  const groups = [
    { id: "income", name: "Income Statement", kind: "bar" },
    { id: "balance", name: "Balance Sheet", kind: "bar" },
    { id: "cash", name: "Cash Flow", kind: "line" },
  ];

  return (
    <div style={S.page}>
      <style>{CSS}</style>
      <header style={S.header}>
        <div style={S.kicker}>SEC EDGAR · 10-K XBRL FACTS</div>
        <h1 style={S.title}>a-filer</h1>
        <p style={S.sub}>
          Type a ticker. Pulls annual figures from 10-K filings, charts the
          trend, and has Claude summarize it.
        </p>
        <div style={S.modeBadge}>
          data source: <strong>{MODE}</strong>
          {MODE === "sample" && " — set WORKER_URL in config.js for live data"}
        </div>
      </header>

      <div style={S.searchRow}>
        <input
          ref={inputRef}
          style={S.input}
          placeholder="TICKER  (e.g. AAPL, HCA, KO)"
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && lookup()}
        />
        <button style={S.btn} onClick={lookup}>
          {status === "loading" ? "READING…" : "READ FILING"}
        </button>
      </div>
      <div style={S.hint}>
        {MODE === "sample"
          ? `Sample companies: ${Object.keys(SAMPLE_DATA).join(" · ")}`
          : `Built-in tickers: ${Object.keys(TICKER_CIK).join(" · ")}`}
      </div>

      {status === "error" && <div style={S.errorBox}>{errorMsg}</div>}

      {status === "ready" && (
        <>
          <div style={S.companyBar}>
            <span style={S.companyName}>{company}</span>
            <span style={S.companyTag}>{ticker.toUpperCase()}</span>
          </div>
          <section style={S.summaryCard}>
            <div style={S.summaryLabel}>ANALYST READ</div>
            {summaryLoading ? (
              <div style={S.summaryLoading}>Claude is reading the numbers…</div>
            ) : (
              <p style={S.summaryText}>{summary}</p>
            )}
          </section>

          {groups.map((g) => {
            const concepts = CONCEPTS.filter((c) => c.group === g.id);
            const years = [
              ...new Set(concepts.flatMap((c) => (series[c.tag] || []).map((d) => d.year))),
            ].sort();
            const chartData = years.map((yr) => {
              const row = { year: yr };
              concepts.forEach((c) => {
                const hit = (series[c.tag] || []).find((d) => d.year === yr);
                row[c.label] = hit ? hit.value : null;
              });
              return row;
            });
            if (!chartData.length) return null;
            return (
              <section key={g.id} style={S.block}>
                <h2 style={S.blockTitle}>{g.name}</h2>
                <div style={S.statRow}>
                  {concepts.map((c) => {
                    const arr = series[c.tag] || [];
                    const latest = arr[arr.length - 1];
                    const prev = arr[arr.length - 2];
                    const delta =
                      latest && prev && prev.value
                        ? ((latest.value - prev.value) / Math.abs(prev.value)) * 100
                        : null;
                    return (
                      <div key={c.tag} style={S.stat}>
                        <div style={S.statLabel}>{c.label}</div>
                        <div style={S.statValue}>{latest ? fmtUSD(latest.value) : "—"}</div>
                        {delta != null && (
                          <div style={{ ...S.statDelta, color: delta >= 0 ? "#3fb27f" : "#d8645b" }}>
                            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}% YoY
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div style={S.chartWrap}>
                  <ResponsiveContainer width="100%" height={260}>
                    {g.kind === "bar" ? (
                      <BarChart data={chartData}>
                        <CartesianGrid stroke="#23211c" vertical={false} />
                        <XAxis dataKey="year" stroke="#7a766c" fontSize={12} />
                        <YAxis stroke="#7a766c" fontSize={12} tickFormatter={fmtUSD} width={70} />
                        <Tooltip contentStyle={TOOLTIP} formatter={(v) => fmtUSD(v)} />
                        {concepts.map((c, i) => (
                          <Bar key={c.tag} dataKey={c.label} fill={PALETTE[i % PALETTE.length]} radius={[3, 3, 0, 0]} />
                        ))}
                      </BarChart>
                    ) : (
                      <LineChart data={chartData}>
                        <CartesianGrid stroke="#23211c" vertical={false} />
                        <XAxis dataKey="year" stroke="#7a766c" fontSize={12} />
                        <YAxis stroke="#7a766c" fontSize={12} tickFormatter={fmtUSD} width={70} />
                        <Tooltip contentStyle={TOOLTIP} formatter={(v) => fmtUSD(v)} />
                        {concepts.map((c, i) => (
                          <Line key={c.tag} dataKey={c.label} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2.5} dot={{ r: 3 }} />
                        ))}
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </section>
            );
          })}
        </>
      )}

      {status === "idle" && (
        <div style={S.placeholder}>↑ Enter a ticker to pull its 10-K financials.</div>
      )}

      <footer style={S.footer}>
        Data: SEC EDGAR companyfacts API · as-filed XBRL values may differ from
        press-release adjusted numbers · not investment advice.
      </footer>
    </div>
  );
}

const PALETTE = ["#c9a227", "#5b8c9b", "#a8654d", "#7d8c5b"];
const TOOLTIP = { background: "#1a1814", border: "1px solid #38342b", borderRadius: 6, color: "#e8e2d4", fontSize: 12 };

const S = {
  page: { minHeight: "100vh", background: "#14120e", color: "#e8e2d4", fontFamily: "'Georgia','Times New Roman',serif", padding: "40px 24px 60px", maxWidth: 880, margin: "0 auto" },
  header: { marginBottom: 24 },
  kicker: { fontFamily: "'Courier New',monospace", fontSize: 11, letterSpacing: 2, color: "#c9a227", marginBottom: 8 },
  title: { fontSize: 44, margin: 0, fontWeight: 400, letterSpacing: -1 },
  sub: { color: "#9b958a", fontSize: 15, lineHeight: 1.6, maxWidth: 560 },
  modeBadge: { fontFamily: "'Courier New',monospace", fontSize: 11, color: "#7a766c", marginTop: 8, padding: "4px 0" },
  searchRow: { display: "flex", gap: 10, marginBottom: 8 },
  input: { flex: 1, background: "#1c1a15", border: "1px solid #38342b", color: "#e8e2d4", padding: "14px 16px", fontSize: 14, fontFamily: "'Courier New',monospace", letterSpacing: 1, outline: "none", borderRadius: 4 },
  btn: { background: "#c9a227", color: "#14120e", border: "none", padding: "0 24px", fontSize: 13, fontFamily: "'Courier New',monospace", letterSpacing: 1, fontWeight: 700, cursor: "pointer", borderRadius: 4 },
  hint: { fontFamily: "'Courier New',monospace", fontSize: 11, color: "#5f5a50", marginBottom: 20, lineHeight: 1.7 },
  errorBox: { background: "#241a16", border: "1px solid #5c3a30", color: "#d8a89a", padding: 16, borderRadius: 4, fontSize: 14, lineHeight: 1.6 },
  companyBar: { display: "flex", alignItems: "baseline", gap: 12, borderBottom: "1px solid #38342b", paddingBottom: 12, marginBottom: 20 },
  companyName: { fontSize: 26 },
  companyTag: { fontFamily: "'Courier New',monospace", fontSize: 13, color: "#c9a227" },
  summaryCard: { background: "#1c1a15", border: "1px solid #38342b", borderLeft: "3px solid #c9a227", padding: "18px 20px", borderRadius: 4, marginBottom: 28 },
  summaryLabel: { fontFamily: "'Courier New',monospace", fontSize: 10, letterSpacing: 2, color: "#c9a227", marginBottom: 8 },
  summaryText: { margin: 0, fontSize: 16, lineHeight: 1.7, color: "#d8d2c4" },
  summaryLoading: { fontSize: 14, color: "#9b958a", fontStyle: "italic" },
  block: { marginBottom: 36 },
  blockTitle: { fontSize: 20, fontWeight: 400, margin: "0 0 14px", color: "#e8e2d4" },
  statRow: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  stat: { flex: "1 1 130px", background: "#1c1a15", border: "1px solid #2c2922", borderRadius: 4, padding: "12px 14px" },
  statLabel: { fontFamily: "'Courier New',monospace", fontSize: 10, letterSpacing: 1, color: "#7a766c", marginBottom: 6 },
  statValue: { fontSize: 22, color: "#e8e2d4" },
  statDelta: { fontFamily: "'Courier New',monospace", fontSize: 11, marginTop: 4 },
  chartWrap: { background: "#1c1a15", border: "1px solid #2c2922", borderRadius: 4, padding: "16px 12px 8px" },
  placeholder: { color: "#5f5a50", fontSize: 15, textAlign: "center", padding: "50px 0", fontStyle: "italic" },
  footer: { marginTop: 40, paddingTop: 16, borderTop: "1px solid #2c2922", fontSize: 11, color: "#5f5a50", fontFamily: "'Courier New',monospace", lineHeight: 1.7 },
};

const CSS = `
  ::selection { background:#c9a227; color:#14120e; }
  input::placeholder { color:#5f5a50; }
  button:hover { opacity:0.88; }
`;
