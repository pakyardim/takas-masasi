// Pages live at their own address: /trade, /draft ... (one HTML file per page, so a shared link
// gets that page's preview). Old links (/#trade) still work and are rewritten to /trade.

/** the page an address points at; `fallback` for "/" or an unknown address */
export function pageFromLocation(ids: string[], fallback: string, loc: { pathname: string; hash: string } = location): string {
  const fromPath = decodeURIComponent(loc.pathname).replace(/^\/+|\/+$/g, "").replace(/\.html$/, "");
  if (ids.includes(fromPath)) return fromPath;
  const fromHash = loc.hash.replace(/^#\/?/, "");
  if (ids.includes(fromHash)) return fromHash;
  return fallback;
}

/** the address of a page; the query (?sezon=2025) is kept, an old #page is dropped */
export const pagePath = (id: string, search = "") => `${id === "home" ? "/" : "/" + id}${search}`;

/** the home page lives at "/" */
export const HOME = "home";
export const hrefOf = (id: string) => (id === HOME ? "/" : `/${id}`);

/** Go to a page from anywhere (a link on the home page, the logo): adds a history entry and lets
 *  the app (listening to popstate) show it. */
export function goTo(id: string) {
  const want = (id === HOME ? "/" : `/${id}`) + location.search;
  if (location.pathname + location.search !== want) history.pushState(null, "", want);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

/** a click that should switch the page here (not open a new tab / window) */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
