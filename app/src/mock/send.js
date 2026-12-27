/** Take a strategy, with its current settings, to the mock money tab. */
export function toMock(x) {
  try { const v = JSON.parse(localStorage.getItem("a-filer:mock")) ?? {}; localStorage.setItem("a-filer:mock", JSON.stringify({ runs: [], ...v, open: null, draft: { ...v.draft, mine: true, when: "next", ...x } })); } catch { /* private mode: the tab opens with its own settings */ }
  window.location.hash = "mock";
}
