# a-filer

Measures how investments move with the market and with each other, helps you offset
market risk, and tests whether portfolio strategies really beat the market.

Live: https://fortisross14-pixel.github.io/a-filer/

| Tab | What it does |
|---|---|
| Portfolio | Beta, volatility and risk by sector for your holdings; how to hedge or offset them; how the mix did in past crashes; a builder for any target beta |
| Market | Correlation grid, sector correlation over time, beta and alpha per asset |
| Strategy lab | Eight strategies replayed month by month, after costs, on US industries since 1963 and on ETFs since 2005 |
| Day trading | Seven intraday rules on 17 symbols with a mock account: adjustable settings, a profit calendar, bar-by-bar replay of any day, and tests for overfitting |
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

### How the day-trading simulator stays honest

- A rule sees only bars that have closed. Its orders work from the next bar. Tests scramble the future and check that nothing earlier changes.
- If a bar touches both the stop and the target, or both breakout levels, the worse outcome is assumed.
- Every order pays a cost, 2 to 10 basis points depending on the symbol.
- Misreported trades that spike and vanish within one bar are trimmed, for stocks and funds only.
- On random prices the rules earn nothing, which the tests check.

## Data

- Prices with dividends: Yahoo Finance, an unofficial feed for personal use that can break. Stooq
  fills in for single stocks, without dividends.
- Industries and factors: [Kenneth French's data library](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html)
- Intraday bars: Yahoo Finance, 5-minute for 60 trading days and hourly for about three years. Hourly crypto since 2017
  comes from [Binance's public archive](https://data.binance.vision)
- Cash rate: 3-month Treasury bill, FRED series DGS3MO

Not investment advice.
