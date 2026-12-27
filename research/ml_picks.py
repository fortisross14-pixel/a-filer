"""Trains the machine-learning models behind "Monthly picks" and writes app/ml-picks.json.

    pip install numpy pandas scikit-learn lightgbm
    python research/ml_picks.py CACHE_FOLDER

Every January the models are trained again on data that ended before the year began, then rank the
S&P 500 for each month of that year. Three kinds are averaged: a linear model, boosted trees and a small
neural network. That average, and buying its top 20, was fixed before any result was seen.
"""
import concurrent.futures as cf, datetime as dt, json, os, sys, time, urllib.parse, urllib.request, warnings
import numpy as np, pandas as pd
warnings.filterwarnings("ignore")
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app")
FIRST, KEEP = 2008, 150
BARS = {}

def download(sym, cache):
    path = os.path.join(cache, f"{sym}.json")
    if not os.path.exists(path):
        q = f"period1={int(dt.datetime(1998, 1, 1, tzinfo=dt.UTC).timestamp())}&period2={int(time.time()) + 86400}&interval=1d&events=div%2Csplit"
        req = urllib.request.Request(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?{q}", headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) market-research"})
        for k in range(4):
            try:
                r = json.load(urllib.request.urlopen(req, timeout=40))["chart"]["result"][0]
                break
            except Exception:
                if k == 3: raise
                time.sleep(4 * (k + 1))
        b, off = r["indicators"], r["meta"].get("gmtoffset", 0)
        with open(path, "w") as f:
            json.dump(dict(t=[dt.datetime.fromtimestamp(s + off, dt.UTC).strftime("%Y%m%d") for s in r["timestamp"]], a=b["adjclose"][0]["adjclose"], **{k[0]: b["quote"][0][k] for k in ("open", "close", "volume")}), f)
    x = json.load(open(path))
    d = pd.DataFrame({k: x[k] for k in "aocv"}, index=[int(s) for s in x["t"]], dtype=float)
    d = d[~d.index.duplicated(keep="last")]
    d = d[(d.a > 0) & (d.c > 0)]
    plain, adj = d.c.pct_change(), d.a.pct_change()
    # Yahoo counts some spin-offs twice; then the plain close is right.
    d["p"] = np.log1p(adj.where(~((adj - plain > 0.08) & (plain > -0.02)), plain).fillna(0)).cumsum()
    return d

def panel(rows, spy, bars):
    """One row per company per week (and per month start): ranks of what was known the evening before buying."""
    D, ids, sector = spy.index.values, [r[0] for r in rows], np.array([r[2] for r in rows])
    wide = lambda k: pd.DataFrame({s: bars[s][k] for s in ids}).reindex(D)[ids]
    A, C, O, V, m = wide("p").ffill(limit=3).values, wide("c"), wide("o"), wide("v"), spy.p.values
    n = A.shape[1]
    lag = lambda k: np.vstack([np.full((k, n), np.nan), A[:-k]])
    roll = lambda X, w, f: getattr(pd.DataFrame(X).rolling(w, min_periods=int(w * 0.7)), f)().values
    r, mk = A - lag(1), np.r_[0, np.diff(m)]
    intra = np.log(C / O).values; over = r - intra
    P, R, M = pd.DataFrame(np.exp(A)), pd.DataFrame(r), pd.Series(mk)
    F = {f"r{k}": A - lag(k) for k in (5, 10, 21, 42, 63, 126, 252)}
    F.update(m12_1=lag(21) - lag(252), m6_1=lag(21) - lag(126), y2_3=lag(252) - lag(756))
    F.update({f"v{w}": roll(r, w, "std") for w in (21, 63, 252)})
    F.update(vr=F["v21"] / F["v252"], max21=roll(r, 21, "max"), min21=roll(r, 21, "min"), skew=roll(r, 126, "skew"))
    F.update(hi=np.log(P / P.rolling(252, min_periods=200).max()).values, lo=np.log(P / P.rolling(252, min_periods=200).min()).values)
    F.update({f"ma{w}": np.log(P / P.rolling(w, min_periods=int(w * 0.8)).mean()).values for w in (20, 50, 200)})
    beta = R.rolling(252, min_periods=200).cov(M).div(M.rolling(252).var(), axis=0).values; own = r - beta * mk[:, None]
    F.update(beta=beta, ivol=roll(own, 63, "std"), rm=roll(own, 252, "sum") - roll(own, 21, "sum"), rrev=roll(own, 21, "sum"))
    F.update(on63=roll(over, 63, "sum"), in63=roll(intra, 63, "sum"), in252=roll(intra, 252, "sum"), on21=roll(over, 21, "sum"))
    money = np.log((C * V).rolling(63, min_periods=40).mean()).values
    F.update(size=money, busy=np.log(V.rolling(21, min_periods=15).mean() / V.rolling(252, min_periods=150).mean()).values, illiq=roll(np.abs(r), 63, "mean") / np.exp(money))
    F.update(sharpe=F["r252"] / F["v252"], steady=roll((r > 0).astype(float), 126, "mean"))
    market = [m - np.log(pd.Series(np.exp(m)).rolling(200).mean().values), M.rolling(21).std().values, np.r_[np.full(63, np.nan), m[63:] - m[:-63]]]
    ends = [i for i in range(len(D) - 1) if D[i] // 100 != D[i + 1] // 100]
    X, info = [], []
    for t in sorted(set(range(780, len(D) - 1, 5)) | {t for t in ends if t >= 780}):
        e = t - 1
        member = np.array([any(a <= D[e] and (b == 0 or b > D[e]) for a, b in row[4]) for row in rows])
        j = np.where(member & np.isfinite(A[e]) & np.isfinite(A[t]) & np.isfinite(F["m12_1"][e]))[0]
        if len(j) < 100: continue
        Z = pd.DataFrame({k: v[e, j] for k, v in F.items()}); g = Z.groupby(sector[j])
        Z["sec_m"], Z["sec_r"] = g["m12_1"].transform("mean"), g["r21"].transform("mean")
        Z["m12_1_s"], Z["r21_s"] = Z.m12_1 - Z.sec_m, Z.r21 - Z.sec_r
        Z = (Z.rank(pct=True) - 0.5).fillna(0)
        for k, v in enumerate(market): Z[f"market{k}"] = v[e]
        known = t + 21 if t + 21 < len(D) else 10**9
        u = min(t + 21, len(D) - 1); gain = np.where(np.isfinite(A[u, j]), A[u, j], A[t, j]) - A[t, j]
        y = pd.Series(np.expm1(gain)).rank(pct=True).values - 0.5
        X.append(Z.values.astype("float32")); info.append(np.c_[np.full(len(j), t), np.full(len(j), known), j, y, np.full(len(j), D[t + 1] // 100 if t in set(ends) else 0)])
    return D, np.vstack(X), np.vstack(info)

def fit_year(args):
    year, D, X, info = args
    import lightgbm as lgb
    from sklearn.neural_network import MLPRegressor
    t, known, y = info[:, 0], info[:, 1], info[:, 3].astype("float32")
    s = np.searchsorted(D, year * 10000) - 1  # last trading day before the year
    test, train = (t >= s) & (t < np.searchsorted(D, (year + 1) * 10000) - 1), (known < s) & (t < s - 1)
    a, b, z = X[train], y[train], X[test]
    k = X.shape[1] - 3; q = a[:, :k]
    linear = z[:, :k] @ np.linalg.solve(q.T @ q + np.eye(k) * len(q) * 0.002, q.T @ b)
    trees = lgb.train(dict(objective="l2", learning_rate=0.04, num_leaves=31, min_data_in_leaf=400, feature_fraction=0.35, bagging_fraction=0.5, bagging_freq=1, lambda_l2=10, num_threads=1, verbose=-1, seed=1), lgb.Dataset(a, b), 200).predict(z)
    rs, mu, sd, net = np.random.RandomState(0), a.mean(0), a.std(0) + 1e-6, 0
    for seed in range(2):
        i = rs.choice(len(a), min(len(a), 120000), replace=False)
        net = net + MLPRegressor(hidden_layer_sizes=(32, 16), alpha=1e-2, learning_rate_init=1e-3, batch_size=1024, max_iter=8, random_state=seed).fit((a[i] - mu) / sd, b[i]).predict((z - mu) / sd)
    return np.where(test)[0], linear, trees, net

def main(cache):
    os.makedirs(cache, exist_ok=True)
    rows = [r for r in json.load(open(os.path.join(ROOT, "sp500.json")))["members"] if r[3]]
    def one(s):
        try: return s, download(s, cache)
        except Exception as e: print("missing", s, repr(e)[:80]); return s, None
    with cf.ThreadPoolExecutor(6) as ex: bars = {s: b for s, b in ex.map(one, [r[0] for r in rows] + ["SPY"]) if b is not None}
    rows = [r for r in rows if r[0] in bars]
    D, X, info = panel(rows, bars["SPY"], bars)
    pred = np.full((len(X), 3), np.nan)
    with cf.ProcessPoolExecutor(min(4, os.cpu_count())) as ex:
        for i, *p in ex.map(fit_year, [(y, D, X, info) for y in range(FIRST, D[-1] // 10000 + 1)]): pred[i] = np.column_stack(p)
    G = pd.DataFrame(pred, columns=["linear", "trees", "net"]); G["t"], G["j"], G["month"] = info[:, 0], info[:, 2].astype(int), info[:, 4].astype(int)
    R = G.groupby("t")[["linear", "trees", "net"]].rank(pct=True); G["ml"], G["net"] = R.sum(axis=1, min_count=3), R.net
    G = G[(G.month >= FIRST * 100 + 1) & G.ml.notna()]
    top = {k: {int(m): [int(j) for j in g.sort_values([k, "j"], ascending=[False, True]).j.head(KEEP)] for m, g in G.groupby("month")} for k in ("ml", "net")}
    with open(os.path.join(ROOT, "ml-picks.json"), "w") as f: json.dump(dict(asOf=int(D[-1]), ids=[r[0] for r in rows], **top), f, separators=(",", ":"))
    print(len(X), "examples,", len(top["ml"]), "months")

if __name__ == "__main__":
    main(sys.argv[1])
