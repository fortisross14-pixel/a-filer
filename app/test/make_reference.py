"""Regenerates reference.json: the same quantities computed by independent libraries.
   pip install gs-quant scipy statsmodels && python test/make_reference.py
gs-quant's statistics run locally and need no Goldman Sachs login."""
import json, pathlib
import numpy as np, pandas as pd, statsmodels.api as sm
import gs_quant.timeseries as ts
from scipy.optimize import minimize

rng = np.random.default_rng(7)
T, n = 300, 6
m = rng.normal(0.0004, 0.01, T)
b = np.linspace(0.3, 1.5, n)
R = np.round(m[:, None] * b + rng.normal(0, 1, (T, n)) * np.linspace(0.004, 0.015, n), 8)
m = np.round(m, 8)

idx = pd.bdate_range("2020-01-01", periods=T + 1)
px = lambda r: pd.Series(np.concatenate([[100], 100 * np.cumprod(1 + r)]), idx)
M = px(m)
gs = [dict(beta=ts.beta(px(R[:, i]), M).iloc[-1], corr=ts.correlation(px(R[:, i]), M).iloc[-1],
           vol=ts.volatility(px(R[:, i]), returns_type=ts.Returns.SIMPLE).iloc[-1] / 100,
           maxDD=ts.max_drawdown(px(R[:, i])).iloc[-1]) for i in range(n)]

# Ledoit-Wolf constant correlation, vectorised from the 2004 paper's appendix
X = R - R.mean(0); s = X.T @ X / T; sd = np.sqrt(np.diag(s)); o = np.outer(sd, sd)
rbar = ((s / o).sum() - n) / (n * (n - 1)); F = rbar * o; np.fill_diagonal(F, np.diag(s))
Y = X ** 2; pi = Y.T @ Y / T - s ** 2
theta = (X ** 3).T @ X / T - np.diag(s)[:, None] * s; np.fill_diagonal(theta, 0)
rho = np.trace(pi) + rbar * (np.outer(1 / sd, sd) * theta).sum()
k = max(0, min(1, (pi.sum() - rho) / ((s - F) ** 2).sum() / T))
S = (k * F + (1 - k) * s) * T / (T - 1)

def slsqp(f, cons, bounds, x0): 
    r = minimize(f, x0, constraints=cons, bounds=bounds, method="SLSQP", options=dict(ftol=1e-15, maxiter=2000)); assert r.success, r; return r.x.tolist()
C = S * 1e4; x0 = np.ones(n) / n; one = dict(type="eq", fun=lambda w: w.sum() - 1)
betas = np.array([g["beta"] for g in gs]); mu = np.array([1, 3, 2, 5, 4, 6.0]) * 1e-4
minvar = slsqp(lambda w: w @ C @ w, [one], [(0, .4)] * n, x0)
target = slsqp(lambda w: w @ C @ w, [one, dict(type="eq", fun=lambda w: w @ betas - 0.9)], [(0, .5)] * n, x0)
sharpe = slsqp(lambda w: -(w @ mu) / np.sqrt(w @ S @ w), [one], [(0, 1)] * n, x0)
held = np.array([0, 0, 0, 0, 100, 200.0])
add = slsqp(lambda x: (held + 100 * x) @ C @ (held + 100 * x) / 1e4, [one], [(0, .5)] * n, x0)

fit = sm.OLS(R[:, 2], sm.add_constant(np.c_[m, R[:, 0]])).fit(cov_type="HAC", cov_kwds=dict(maxlags=3, use_correction=True))
out = dict(m=m.tolist(), R=R.T.tolist(), gs=gs, shrink=k, S=S.tolist(), minvar=minvar, target=target, mu=mu.tolist(), sharpe=sharpe,
           add=add, ols=dict(coef=fit.params.tolist(), se=fit.bse.tolist(), r2=fit.rsquared))
pathlib.Path(__file__).with_name("reference.json").write_text(json.dumps(out, default=float))
