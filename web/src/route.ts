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
export const pagePath = (id: string, search = "") => `/${id}${search}`;

