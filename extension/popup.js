// Popup: collects settings and shows progress. The sync itself runs in background.js,
// so closing this popup does not stop it.
const $ = (s) => document.querySelector(s);
let tab = null;
let page = null;      // league path of the open Yahoo tab: {base, lid, year, current}

const isFantasyHost = (h) => /(^|\.)fantasysports\.yahoo\.com$/.test(h);

/** The league in a Yahoo address. The path is kept as is up to the league id, whatever form an
 *  old season's address has: "/nba/56909/3" -> {base: "/nba/56909", lid: "56909"},
 *  "/2025/nba/12345", "/nba/2025/12345", "/archive/nba/2025/12345" -> year 2025, lid 12345.
 *  `current`: the running season's form (basketball.fantasysports.yahoo.com/nba/<id>). */
function leaguePage(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || !isFantasyHost(u.hostname)) return null;
  const seg = u.pathname.split("/").filter(Boolean);
  const i = seg.findIndex((x) => x.toLowerCase() === "nba");
  if (i < 0) return null;
  const isYear = (x) => /^(19|20)\d\d$/.test(x || "");
  let year = isYear(seg[i - 1]) ? seg[i - 1] : null;
  let j = i + 1;
  // "/nba/2025/12345": a year, then the league (team ids are short, "/nba/2024/3" is league 2024's team 3)
  if (isYear(seg[j]) && /^\d{3,}$/.test(seg[j + 1] || "")) { year = seg[j]; j += 1; }
  if (!/^\d+$/.test(seg[j] || "")) return null;
  const base = "/" + seg.slice(0, j + 1).join("/");
  const current = u.hostname === "basketball.fantasysports.yahoo.com" && base === `/nba/${seg[j]}`;
  return { base, year, lid: seg[j], current };
}

/** A page without a league id in its address (e.g. Yahoo's league history page for a season,
 *  "/league/<league name>/2025"): find the old season's league in the page's links.
 *  The running season's league (`currentLid`) is not a candidate.
 *  -> {page, sample}: sample = a few league-like link paths, shown when nothing is found. */
async function leagueFromLinks(tab, currentLid) {
  let hrefs = [];
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: () => [...document.querySelectorAll("a[href]")].map((a) => a.href),
    });
    hrefs = res?.result || [];
  } catch { return { page: null, sample: [] }; }
  const year = (new URL(tab.url).pathname.match(/\/((?:19|20)\d\d)(?:\/|$)/) || [])[1] || null;
  const byLid = new Map();               // lid -> {bases: Map(base -> count), years, n}
  for (const h of hrefs) {
    const p = leaguePage(h);
    if (!p || p.lid === currentLid) continue;
    const c = byLid.get(p.lid) || { bases: new Map(), years: new Set(), n: 0 };
    c.n++;
    c.bases.set(p.base, (c.bases.get(p.base) || 0) + 1);
    if (p.year) c.years.add(p.year);
    byLid.set(p.lid, c);
  }
  const ranked = [...byLid.entries()].sort(([, a], [, b]) =>
    Number(year != null && b.years.has(year)) - Number(year != null && a.years.has(year)) || b.n - a.n);
  if (ranked.length) {
    const [lid, c] = ranked[0];
    const base = [...c.bases.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { page: { base, lid, year: year || [...c.years][0] || null, current: false, fromLinks: true }, sample: [] };
  }
  const sample = [...new Set(hrefs.filter((h) => { try { const u = new URL(h); return isFantasyHost(u.hostname) && /\/(nba|league)\//i.test(u.pathname); } catch { return false; } })
    .map((h) => { const u = new URL(h); return u.pathname + u.search; }))].slice(0, 6);
  return { page: null, sample };
}

function show(state) {
  if (!state) return;
  const stale = state.running && Date.now() - (state.at || 0) > 180_000;
  $("#status").textContent = stale ? "Senkron 3 dakikadır ilerlemiyor; tekrar başlatabilirsin (okunan günler korunur)." : state.msg || "";
  $("#status").className = state.cls || "";
  const busy = !!state.running && !stale;
  // an old season's page must not replace the running season
  $("#sync").disabled = busy || !onYahoo() || (page && !page.current);
  $("#sync").textContent = busy ? "Senkronize ediliyor…" : "Senkronize et";
  $("#history").disabled = busy || !page;
  $("#cancel").hidden = !state.running;
}
const onYahoo = () => { try { return isFantasyHost(new URL(tab?.url || "").hostname); } catch { return false; } };

chrome.storage.onChanged.addListener((c) => { if (c.sync) show(c.sync.newValue); });

(async () => {
  const saved = await chrome.storage.local.get(["server", "lid", "sync"]);
  if (saved.server) $("#server").value = saved.server;
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  page = leaguePage(tab?.url || "");
  let sample = [];
  if (!page && onYahoo()) ({ page, sample } = await leagueFromLinks(tab, saved.lid));
  if (page?.fromLinks) {
    if (saved.lid) $("#lid").value = saved.lid;
    $("#league").textContent = `Bu sayfadaki bağlantılardan eski sezonun ligi bulundu: ID ${page.lid}${page.year ? ` (${page.year} sezonu)` : ""}. "Geçmiş sezonu oku"ya bas.`;
  } else if (page) {
    if (page.current) $("#lid").value = page.lid;
    else if (saved.lid) $("#lid").value = saved.lid;
    $("#league").textContent = page.current
      ? `Lig ${page.lid} algılandı.`
      : `Lig ${page.lid} algılandı${page.year ? ` (${page.year} sezonu sayfası)` : ""}. Bu bir eski sezonsa "Geçmiş sezonu oku"yu kullan.`;
  } else if (saved.lid) {
    $("#lid").value = saved.lid;
  }
  if (!onYahoo()) {
    $("#league").textContent = "Önce bir sekmede Yahoo Fantasy'deki ligini aç.";
  } else if (!page) {
    // tell which address was not understood, so it can be reported
    let addr = tab.url;
    try { const u = new URL(tab.url); addr = u.hostname + u.pathname; } catch {}
    $("#league").textContent = `Bu adreste lig bulunamadı: ${addr}. Sayfada eski sezonun ligine bağlantı da yok. ` +
      (sample.length ? `Sayfadaki lig bağlantıları: ${sample.join("  ")}` : "Bu sayfadan bir takıma tıklayıp o sayfada tekrar dene.");
  }
  show(saved.sync || { running: false });
})();

$("#open").addEventListener("click", () => chrome.tabs.create({ url: $("#server").value }));

$("#sync").addEventListener("click", async () => {
  const lid = $("#lid").value.trim();
  const server = $("#server").value.trim().replace(/\/$/, "");
  if (!/^\d+$/.test(lid)) return show({ msg: "Lig ID sayı olmalı.", cls: "err" });
  await chrome.storage.local.set({ server, lid });
  const r = await chrome.runtime.sendMessage({ type: "start-sync", tabId: tab.id, lid, base: `/nba/${lid}`, server, force: $("#force").checked });
  if (!r?.ok) show({ msg: r?.error || "Başlatılamadı.", cls: "err" });
});

$("#history").addEventListener("click", async () => {
  if (!page) return show({ msg: "Önce Yahoo'da eski sezonun lig sayfasını aç.", cls: "err" });
  const server = $("#server").value.trim().replace(/\/$/, "");
  await chrome.storage.local.set({ server });
  const r = await chrome.runtime.sendMessage({ type: "start-history", tabId: tab.id, lid: page.lid, base: page.base, yearHint: page.year, server, force: $("#force").checked });
  if (!r?.ok) show({ msg: r?.error || "Başlatılamadı.", cls: "err" });
});

$("#cancel").addEventListener("click", () => chrome.runtime.sendMessage({ type: "cancel-sync" }));
