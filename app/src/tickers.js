/**
 * Ticker -> CIK map. EDGAR identifies companies by CIK, not ticker.
 * This is a curated subset for instant use. To support every ticker,
 * the Worker exposes a /tickers route returning SEC's full list —
 * fetch it once and merge into this map.
 */
export const TICKER_CIK = {
  AAPL: "0000320193", MSFT: "0000789019", GOOGL: "0001652044",
  AMZN: "0001018724", META: "0001326801", NVDA: "0001045810",
  TSLA: "0001318605", NFLX: "0001065280", JPM: "0000019617",
  KO: "0000021344", DIS: "0001744489", WMT: "0000104169",
  HCA: "0000860730", UNH: "0000731766", CVS: "0000064803",
  PFE: "0000078003", JNJ: "0000200406", INTC: "0000050863",
};
