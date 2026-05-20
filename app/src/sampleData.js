/**
 * Bundled sample data — lets a-filer render fully before the Worker is
 * deployed. Figures are illustrative, rounded approximations of public
 * 10-K filings and are NOT exact as-filed values. Once WORKER_URL is
 * set in config.js, live EDGAR data replaces this entirely.
 *
 * Shape mirrors what extractAnnual() produces from real XBRL facts:
 *   { conceptTag: [ {year, value}, ... ] }
 */
export const SAMPLE_DATA = {
  AAPL: {
    entityName: "Apple Inc. (sample)",
    series: {
      Revenues: y([2021, 365817], [2022, 394328], [2023, 383285], [2024, 391035]),
      NetIncomeLoss: y([2021, 94680], [2022, 99803], [2023, 96995], [2024, 93736]),
      GrossProfit: y([2021, 152836], [2022, 170782], [2023, 169148], [2024, 180683]),
      OperatingIncomeLoss: y([2021, 108949], [2022, 119437], [2023, 114301], [2024, 123216]),
      Assets: y([2021, 351002], [2022, 352755], [2023, 352583], [2024, 364980]),
      Liabilities: y([2021, 287912], [2022, 302083], [2023, 290437], [2024, 308030]),
      StockholdersEquity: y([2021, 63090], [2022, 50672], [2023, 62146], [2024, 56950]),
      NetCashProvidedByUsedInOperatingActivities: y([2021, 104038], [2022, 122151], [2023, 110543], [2024, 118254]),
    },
  },
  HCA: {
    entityName: "HCA Healthcare, Inc. (sample)",
    series: {
      Revenues: y([2021, 58752], [2022, 60233], [2023, 64968], [2024, 70603]),
      NetIncomeLoss: y([2021, 6956], [2022, 5643], [2023, 5242], [2024, 5763]),
      GrossProfit: y([2021, 24500], [2022, 24100], [2023, 25800], [2024, 27900]),
      OperatingIncomeLoss: y([2021, 10800], [2022, 9200], [2023, 9400], [2024, 10300]),
      Assets: y([2021, 50742], [2022, 52438], [2023, 56745], [2024, 61231]),
      Liabilities: y([2021, 53600], [2022, 55900], [2023, 58200], [2024, 60100]),
      StockholdersEquity: y([2021, -2853], [2022, -3462], [2023, -1455], [2024, 1131]),
      NetCashProvidedByUsedInOperatingActivities: y([2021, 9379], [2022, 8477], [2023, 9026], [2024, 10510]),
    },
  },
  KO: {
    entityName: "The Coca-Cola Company (sample)",
    series: {
      Revenues: y([2021, 38655], [2022, 43004], [2023, 45754], [2024, 47061]),
      NetIncomeLoss: y([2021, 9771], [2022, 9542], [2023, 10714], [2024, 10631]),
      GrossProfit: y([2021, 23298], [2022, 25004], [2023, 27234], [2024, 28710]),
      OperatingIncomeLoss: y([2021, 10308], [2022, 10909], [2023, 11311], [2024, 9992]),
      Assets: y([2021, 94354], [2022, 92763], [2023, 97703], [2024, 100549]),
      Liabilities: y([2021, 66012], [2022, 66937], [2023, 68472], [2024, 70200]),
      StockholdersEquity: y([2021, 22999], [2022, 24105], [2023, 27480], [2024, 24856]),
      NetCashProvidedByUsedInOperatingActivities: y([2021, 12625], [2022, 11018], [2023, 11599], [2024, 6805]),
    },
  },
};

function y(...pairs) {
  return pairs.map(([year, valInMillions]) => ({
    year: String(year),
    value: valInMillions * 1e6, // store in dollars, like real XBRL
  }));
}
