// What each account charges. Figures come from the companies' own published prices, looked up on the date below.
export const CHECKED = "27 December 2026";
/**
 * share/min/cap: commission per share, its minimum, and its most as a part of the trade. order: flat fee ("eur" in euros).
 * regs: US charges on sales are passed on. fx: currency conversion for people whose money isn't in dollars, on "each" order or "once" each way.
 * frac: parts of a share can be bought. short: can bet on a fall. funds: US-listed funds such as SPY can be bought (EU rules keep most of them from private investors).
 */
export const ACCOUNTS = [
  { id: "ibkr", name: "Interactive Brokers", plan: "Pro, fixed prices", share: 0.005, min: 1, cap: 0.01, regs: true, fx: { rate: 0.00002, min: 2, when: "once" }, frac: true, short: true, funds: true,
    says: "$0.005 a share, at least $1 an order", more: "The $1 minimum is limited to 1% of small orders. Can bet on falls.", url: "https://www.interactivebrokers.com/en/pricing/commissions-stocks.php" },
  { id: "schwab", name: "Charles Schwab", plan: "US residents", regs: true, frac: true, short: true, funds: true, dollarsOnly: true,
    says: "No commission", more: "Only the small US charges on sales. Can bet on falls with a margin account.", url: "https://www.schwab.com/pricing" },
  { id: "t212", name: "Trading 212", plan: "Invest account", fx: { rate: 0.0015, when: "each" }, frac: true, short: false, funds: false,
    says: "No commission", more: "0.15% for converting money on every order, unless you hold dollars. Can't bet on falls.", url: "https://helpcentre.trading212.com/hc/en-us/articles/11471996799517-What-are-the-fees-in-the-Invest-ISAs-and-SIPP" },
  { id: "degiro", name: "DEGIRO", plan: "Custody account", order: 2, eur: true, yearly: { eur: 5, cap: 0.005 }, fx: { rate: 0.0025, when: "each" }, frac: false, short: false, funds: false,
    says: "€2 an order", more: "0.25% for converting money on every order, and up to €5 a year for two US exchanges. Whole shares only.", url: "https://www.degiro.ie/fees" },
  { id: "tr", name: "Trade Republic", plan: "Best Price orders", order: 1, eur: true, frac: true, short: false, funds: false,
    says: "€1 an order", more: "Trades in euros, so conversion is hidden in the price. Raise the slippage below if you want to allow for it.", url: "https://traderepublic.com/en-de/pricing" },
  { id: "custom", name: "Your own fees", plan: "Type them in", frac: true, short: true, funds: true, says: "Set each fee yourself", more: "For any broker that isn't listed. Set everything to zero to see the strategy without fees." },
];
export const OWN = { order: 1, pct: 0, fx: 0, frac: true, short: false };
/** The account's rules in dollars. home: is the person's money in "usd" or "other"? */
export function terms(id, home, own = OWN, eurusd = 1.07) {
  const a = ACCOUNTS.find((x) => x.id === id) ?? ACCOUNTS[0], k = a.eur ? eurusd : 1;
  if (a.id === "custom") return { ...a, order: own.order, pct: own.pct / 100, frac: own.frac, short: own.short, fxEach: own.fx / 100, fxOnce: null };
  const fx = home === "other" ? a.fx : null;
  return { ...a, order: (a.order ?? 0) * k, yearly: a.yearly && { most: a.yearly.eur * eurusd, cap: a.yearly.cap }, fxEach: fx?.when === "each" ? fx.rate : 0, fxOnce: fx?.when === "once" ? fx : null };
}
// SEC Section 31 fee since 4 April 2026, and FINRA's trading activity fee. Both are charged on sales only.
const SEC = 20.6e-6, TAF = 0.000195, TAF_MOST = 9.79;
/** Commission and US charges for one order, in dollars. */
export function brokerFee(t, shares, value, sell) {
  if (!(shares > 0)) return 0;
  let f = (t.order ?? 0) + (t.pct ?? 0) * value;
  if (t.share) f += Math.min(Math.max(t.min, t.share * shares), t.cap * value);
  if (sell && t.regs) f += SEC * value + Math.min(TAF_MOST, TAF * shares);
  return f;
}
/** Changing money into or out of dollars once. */
export const convert = (t, money) => (t.fxOnce ? Math.min(money, Math.max(t.fxOnce.min, money * t.fxOnce.rate)) : 0);
/** The most shares a budget buys with every cost included. */
export function affordable(t, budget, price, slip) {
  const each = price * (1 + slip + t.fxEach); let n = Math.max(0, budget / each);
  for (let i = 0; i < 4; i++) n = Math.max(0, (budget - brokerFee(t, n, n * price, false)) / each);
  if (t.frac) return n * price < 1 ? 0 : n;
  n = Math.floor(n + 1e-9);
  while (n > 0 && n * each + brokerFee(t, n, n * price, false) > budget + 1e-9) n--;
  return n;
}
