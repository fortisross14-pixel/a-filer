import React, { useEffect, useState } from "react";
import { loadAll } from "./data.js";
import { day } from "./format.js";
import Market from "./Market.jsx";
import Portfolio from "./Portfolio.jsx";
import Lab from "./Lab.jsx";
import Invest from "./invest/Invest.jsx";
import Day from "./day/Day.jsx";
import Theory from "./Theory.jsx";

const TABS = [["portfolio", "Portfolio", Portfolio], ["market", "Market", Market], ["lab", "Strategy lab", Lab], ["invest", "Monthly picks", Invest], ["day", "Day trading", Day], ["theory", "Theory", Theory]];
const fromHash = () => { const h = window.location.hash.slice(1); return TABS.some((t) => t[0] === h) ? h : "portfolio"; };

export default function App() {
  const [db, setDb] = useState(null), [err, setErr] = useState(null), [tab, setTab] = useState(fromHash);
  useEffect(() => { loadAll().then(setDb, (e) => setErr(e.message)); const f = () => setTab(fromHash()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const View = TABS.find((t) => t[0] === tab)[2];
  return <><header><h1>a-filer</h1><nav>{TABS.map(([id, name]) => <a key={id} href={`#${id}`} aria-current={id === tab ? "page" : undefined}>{name}</a>)}</nav></header>
    <main>{err ? <p role="alert">{err} Run <code>npm run data</code>, then reload.</p> : db ? <View db={db} /> : <p className="busy">Loading market history…</p>}</main>
    <footer>{db && `Prices to ${day(db.etf.asOf)}. `}Past behaviour, not a forecast, and not investment advice.</footer></>;
}
