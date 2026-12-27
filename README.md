# a-filer

Measures how investments move with the market and with each other, helps you offset
market risk, and tests whether portfolio strategies really beat the market.

Live: https://fortisross14-pixel.github.io/a-filer/

| Tab | What it does |
|---|---|
| Portfolio | Beta, volatility and risk by sector for your holdings; how to hedge or offset them; how the mix did in past crashes; a builder for any target beta |
| Market | Correlation grid, sector correlation over time, beta and alpha per asset |
| Strategy lab | Eight strategies replayed month by month, after costs, on US industries since 1963 and on ETFs since 2005 |
| Monthly picks | Stand on any day since 2008 with $100,000: a model picks S&P 500 companies from prices known by then, and you watch the month play out. Adjustable signals or machine learning, your own test months, every earlier month, and a check on tuning |
| Day trading | Seven intraday rules on 17 symbols with a mock account: adjustable settings, a profit calendar, bar-by-bar replay of any day, and tests for overfitting |
| Mock money | Pick an amount, an account with its real fees and a strategy, then press start. It trades every market day from then on, beside the same money in an S&P 500 fund. Several accounts can run at once, and rehearsals can start on a past date |
| Theory | The ideas behind it, their limits, and quant versus quantum |

## Run it

```bash
cd app
npm install
npm run data   # downloads market history into public/data (not committed)
npm run dev
npm test
```

To track other tickers, add a line to `app/universe.json` (or `app/day-universe.json` for day trading) and run `npm run data` again.

## How it works

It is a static site with no server, accounts or keys. A GitHub Action downloads prices after each
US close, runs the tests, and publishes. If a download fails, the live site stays as it was.
All calculations run in the browser, and holdings are stored only there.

- `app/scripts/` downloads and packs the data
- `app/src/engine/` statistics, covariance shrinkage, optimiser, strategies, backtest
- `app/test/` checks the engine against gs-quant, SciPy and statsmodels, and checks that backtests
  cannot see the future and find no edge in made-up markets that have none

### How monthly picks stay honest

- The model sees prices up to the evening before, buys at the next close, and picks only from companies in the index that evening.
- `app/sp500.json` holds who joined and left, from Wikipedia as of 27 December 2026. Later changes must be added by hand.
- Yahoo drops companies that failed or were bought. Compared with RSP, a real equal-weight fund, that flatters results by
  nothing measurable from 2024, about 1% a year from 2012 to 2023, and nearly 4% a year before 2012. It will grow as more companies disappear.
- `research/ml_picks.py` trains the machine-learning models and writes `app/ml-picks.json`. Run it again to cover months after December 2026.

### How the day-trading simulator stays honest

- A rule sees only bars that have closed. Its orders work from the next bar. Tests scramble the future and check that nothing earlier changes.
- If a bar touches both the stop and the target, or both breakout levels, the worse outcome is assumed.
- Every order pays a cost, 2 to 10 basis points depending on the symbol.
- Misreported trades that spike and vanish within one bar are trimmed, for stocks and funds only.
- On random prices the rules earn nothing, which the tests check.

### How mock money works

- There is no server. Each time the page opens, it works out every trade since the start from the published prices, so nothing is missed
  while it is closed. The exception is day trading: 5-minute prices last about 60 trading days, so open the page at least every two months.
- An account's first trade is in the first session that opens after you press start. Settings are fixed from then on, and each decision and its
  price are saved in the browser, so later price corrections can't rewrite it.
- `app/src/engine/mock/accounts.js` holds the fees, taken from each company's published prices on 27 December 2026. Update them there.
- `app/src/engine/mock/calendar.js` lists market holidays through 2027. Add later years there.
- Taxes, interest on cash, dividends paid as cash and moves in the exchange rate are left out. Dividends count as reinvested.

## Data

- Prices with dividends: Yahoo Finance, an unofficial feed for personal use that can break. Stooq
  fills in for single stocks, without dividends.
- Industries and factors: [Kenneth French's data library](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html)
- S&P 500 membership: Wikipedia, [current](https://en.wikipedia.org/wiki/List_of_S%26P_500_companies) and [historical](https://en.wikipedia.org/wiki/Historical_components_of_the_S%26P_500) lists, CC BY-SA 4.0
- Intraday bars: Yahoo Finance, 5-minute for 60 trading days and hourly for about three years. Hourly crypto since 2017
  comes from [Binance's public archive](https://data.binance.vision)
- Cash rate: 3-month Treasury bill, FRED series DGS3MO. Dollars per euro: FRED series DEXUSEU

Not investment advice.
