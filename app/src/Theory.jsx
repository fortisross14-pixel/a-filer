import React, { useState } from "react";
import { Slider } from "./ui.jsx";
import { num, signed } from "./format.js";

const A = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

/** What beta does to a good and a bad year, with cash at 4% and picks that add nothing. */
function Beta() {
  const [b, setB] = useState(1), year = (m) => 0.04 + b * (m - 0.04);
  return <section className="hero"><h2>Cancel the market's risk and you cancel its reward too</h2><p>Move beta and watch both years at once. Only skill at picking adds something on top.</p>
    <div className="years">{[["When the market gains 20%", 0.2], ["When the market loses 20%", -0.2]].map(([t, m]) => { const v = year(m); return <div key={t}><div className="eyebrow">{t}</div><div className="big">{signed(v)}</div><div className="axis"><i style={{ [v < 0 ? "right" : "left"]: "50%", width: `${(Math.abs(v) / 0.34) * 50}%` }} /></div></div>; })}</div>
    <div style={{ marginTop: 26 }}><Slider label="Your beta" min={0} max={1.5} step={0.05} value={b} show={(v) => num(v)} onChange={setB} help={b < 0.03 ? "Fully offset: you earn cash interest either way" : b < 0.97 ? "Partly offset: smaller falls and smaller gains" : b < 1.03 ? "You own the market" : "You own more than the market, so both grow"} /></div>
    <p className="dim" style={{ margin: "14px 0 0" }}>Example with cash paying 4% and holdings that earn exactly what their beta predicts.</p></section>;
}

export default function Theory() {
  return <article><Beta />
    <section><h2>What your MBA course was describing</h2>
      <p>The number is called <b>beta</b>: how much a holding moves when the market moves 1%. (Delta is the same idea for options.) Combine holdings whose betas cancel and you have a <b>market-neutral</b> portfolio.</p>
      <p>Cancelling beta removes the market's risk, and its reward with it. What remains is cash interest plus <b>alpha</b>, the return beta doesn't explain. So a neutral portfolio beats the market only if your picks have alpha. Correlation alone cannot supply it.</p>
      <p>What correlation does supply is lower risk for the same return. If a mix earns more per unit of risk than the market, you can hold more of it, with borrowed money if needed, and come out ahead at equal risk. That is the honest version of “beating the market with correlations”.</p></section>
    <section><h2>What improves on it</h2>
      <h3>Distrust measured correlations</h3><p>A few years of prices give noisy estimates, and an optimiser picks precisely the ones that are wrong in your favour. This tool pulls them towards the average first (<A href="https://www.ledoit.net/honey.pdf">Ledoit and Wolf</A>).</p>
      <h3>Don't forecast returns from past returns</h3><p>Average returns take decades to measure. Risk takes months. Minimum variance and risk parity therefore use only risk. “Best past Sharpe” in the lab uses past returns too, so you can compare.</p>
      <h3>Diversify across causes, not names</h3><p>Sectors of one stock market fall together in a crash. Bonds, gold and foreign shares answer to different forces, though 2022 showed bonds and shares can fall together too.</p>
      <h3>Low beta has paid more than theory says</h3><p>Calm shares have historically earned more than their beta justified. <A href="https://www.nber.org/papers/w16601">Frazzini and Pedersen</A> built a strategy on it. <A href="https://mysimon.rochester.edu/novy-marx/research/BABAB.pdf">Novy-Marx and Velikov</A> found that trading costs take over half its profit, and that what's left is mostly explained by owning profitable, conservatively run companies.</p>
      <h3>Count your attempts</h3><p>Try enough strategies and one will look brilliant by luck. The lab tests eight, so it asks for a t-value of 2.73 rather than the usual 2.</p></section>
    <section><h2>Monthly picks: what the tests found</h2>
      <p>The model ranks S&P 500 companies and holds the best 20 for a month. When it was built, in December 2026, it beat the market in all five of the first test months. Over 2024 to 2026 as a whole it still fell behind: 9.4% a year against 17.3%.</p>
      <h3>Five months can't choose a model</h3><p>Of 300 settings, the best on those five months led by 6.9% a month. Over the 192 months before, it led by 0.06% and ranked 141st.</p>
      <h3>Machine learning didn't change that</h3><p>A linear model, boosted trees and a neural network were trained on 42 facts per company, again each January and only on earlier data. Averaged, they made 12.4% a year from 2012, against 14.5% for the S&P 500. Models that tried to time the market did worse than staying invested.</p>
      <h3>Old signals have faded</h3><p>Since 1927, last year's top tenth of shares beat the market by 0.55% a month, counting companies that failed. Since 2000 the lead is 0.25%, too small to tell from luck.</p>
      <h3>The safety brake is insurance</h3><p>Moving to cash in weak markets cut the worst fall since 2008 from 60% to 25%. Since 2012 it cost about 5% a year.</p></section>
    <section><h2>Day trading: what the tests found</h2>
      <p>The Day trading tab replays seven rules, some from published papers. When it was built, in December 2026, none made money reliably across the 15 funds and stocks once costs were paid. Over the longer histories, the best gained about 6 basis points per trade, several lost even before costs, and getting in and out costs about 5.</p>
      <h3>The nearest miss</h3><p>Betting against yesterday's big move, only in volatile spells, made 2.2% a year from 2004 to 2026 at its original settings. Tuned on the earlier years, it made 4.6% a year on the later ones, with a t-value of 2.2. About 90 variants were tried, and the luckiest of 90 worthless ones would reach about 2.5. Re-tuned as it went, it made 1% a year.</p>
      <h3>Short tests flatter</h3><p>Over the latest 60 days, the opening range breakout made money in 10 of 15 funds and stocks. Over three years of hourly bars, it did in 1 of 15.</p>
      <h3>Real patterns wear out</h3><p>Following Bitcoin's big days gained 0.3% to 0.5% per trade from 2017 to 2020. By 2025 it gained nothing. On Ethereum, the best settings turned $1 into almost $12 up to early 2023, then lost 62%.</p>
      <h3>Most people lose</h3><p>Of people in Brazil who day traded futures for more than 300 days, <A href="https://ideas.repec.org/p/fgv/eesptd/525.html">97% lost money</A>. In Taiwan, about <A href="https://faculty.haas.berkeley.edu/odean/papers/day%20traders/Day%20Trading%20Skill%20110523.pdf">1,000 of 360,000</A> day traders could beat the market predictably.</p></section>
    <section><h2>Quant and quantum are different things</h2>
      <p><b>Quant</b> trading means using statistics. <A href="https://github.com/goldmansachs/gs-quant">gs-quant</A> is Goldman Sachs' toolkit for it. Its pricing and market data need an institutional client login. Its statistics functions are open, and this tool's figures are tested against them.</p>
      <p><b>Quantum</b> trading would mean using quantum computers. For choosing portfolios, there is no return in it today: a <A href="https://arxiv.org/abs/2509.17876">2025 benchmark</A> on 250 problems with up to 1,000 assets found ordinary methods consistently better, and solved such problems exactly within seconds. A faster solver wouldn't help anyway, because the hard part is knowing the inputs.</p></section>
    <section><h2>What these tests leave out</h2>
      <ul><li>Tax, which hits strategies that trade often hardest.</li><li>The sector funds that exist today are the ones that survived. The industry history avoids this, since it includes companies that later failed.</li><li>The industry portfolios couldn't be bought cheaply for most of that period.</li><li>Betas and correlations change, most of all in a crisis.</li></ul></section>
  </article>;
}
