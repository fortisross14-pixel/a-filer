import React, { useEffect, useState } from "react";
import { loadAll } from "./data.js";
import { day, signed } from "./format.js";
import { Loading } from "./ui.jsx";
import Market from "./Market.jsx";
import Portfolio from "./Portfolio.jsx";
import Lab from "./Lab.jsx";
import Invest from "./invest/Invest.jsx";
import Day from "./day/Day.jsx";
import Mock from "./mock/Mock.jsx";
import Theory from "./Theory.jsx";

// id, name, short name for the phone bar, page, icon
const TABS = [
  ["portfolio", "Portfolio", "Portfolio", Portfolio, "M11 3a8 8 0 1 0 8 8h-8zM14.5 2.600a7 7 0 0 1 4.9 4.900h-4.900z"],
  ["market", "Market", "Market", Market, "M3 3h7v7H3zM12.5 3H19v4h-6.500zM12.5 9.500H19V19h-6.500zM3 12.500h7V19H3z"],
  ["lab", "Strategy lab", "Lab", Lab, "M8.5 3h5M9.5 3v6L4.5 17.500a1.3 1.3 0 0 0 1.1 2h10.800a1.3 1.3 0 0 0 1.1-2L12.5 9V3M7 14h8"],
  ["invest", "Monthly picks", "Picks", Invest, "M3 5.500h16V19H3zM3 9.500h16M7.5 3v4M14.5 3v4M8 14.300l2.2 2.2 4-4"],
  ["day", "Day trading", "Day", Day, "M6 3v3M6 14v4M3.8 6h4.400v8H3.800zM16 4v4M16 15v4M13.8 8h4.400v7h-4.400z"],
  ["mock", "Mock money", "Mock", Mock, "M3 6.500h16V18H3zM3 6.500 14.500 3.500v3M14 12.300h1.500M3 10h16"],
  ["theory", "Theory", "Theory", Theory, "M11 5.500C9 4 6 3.7 3 4v13.500c3-.3 6 0 8 1.5 2-1.5 5-1.8 8-1.500V4c-3-.3-6 0-8 1.500zM11 5.500V19"],
];
const fromHash = () => { const h = window.location.hash.slice(1).split("=")[0]; return TABS.some((t) => t[0] === h) ? h : "portfolio"; };

export default function App() {
  const [db, setDb] = useState(null), [err, setErr] = useState(null), [tab, setTab] = useState(fromHash);
  useEffect(() => { loadAll().then(setDb, (e) => setErr(e.message)); const f = () => { setTab(fromHash()); window.scrollTo(0, 0); }; window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const [, title, , View] = TABS.find((t) => t[0] === tab), last = db?.etf.mkt.at(-1);
  useEffect(() => { document.title = `${title} · a-filer`; }, [title]);
  return <><header className="top"><div><h1 className="brand"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#2447e6" /><path d="M6 19l5.5-6 4 3.500L22 8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>a-filer</h1>
    <nav>{TABS.map(([id, name, short, , icon]) => <a key={id} href={`#${id}`} aria-label={name} aria-current={id === tab ? "page" : undefined}><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg><span className="long">{name}</span><span className="short">{short}</span></a>)}</nav>
    {db && <div className="quote"><b>S&P 500</b> <b className={last >= 0 ? "up" : "down"}>{signed(last, 2)}</b> <span>{day(db.etf.asOf)}</span></div>}</div></header>
    <main>{err ? <section><p role="alert">{err} Run <code>npm run data</code>, then reload.</p></section> : db ? <View key={tab} db={db} /> : <Loading>Loading market history…</Loading>}</main>
    <footer>{db && `Prices to ${day(db.etf.asOf)}. `}Past behaviour, not a forecast, and not investment advice.</footer></>;
}
