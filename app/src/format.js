const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const minus = (s) => (/^-0(\.0*)?%?$/.test(s) ? s.slice(1) : s.replace("-", "−"));
export const pct = (x, d = 1) => (x == null || !Number.isFinite(x) ? "–" : minus(`${(x * 100).toFixed(d)}%`));
export const signed = (x, d = 1) => (x > 0 ? "+" : "") + pct(x, d);
export const num = (x, d = 2) => (x == null || !Number.isFinite(x) ? "–" : minus(x.toFixed(d)));
export const usd = (x) => minus(x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }));
export const day = (d) => `${d % 100} ${M[(Math.floor(d / 100) % 100) - 1]} ${Math.floor(d / 1e4)}`;
export const mon = (d) => `${M[(Math.floor(d / 100) % 100) - 1]} ${Math.floor(d / 1e4)}`;
