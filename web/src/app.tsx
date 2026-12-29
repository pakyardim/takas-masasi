import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { ProfileHost } from "./Profile";
import { loadLeague, setMyTeam, setSeason, store } from "./store";
import { Draft } from "./tabs/Draft";
import { Moves } from "./tabs/Moves";
import { Power } from "./tabs/Power";
import { Standings } from "./tabs/Standings";
import { Trade } from "./tabs/Trade";
import { Injuries } from "./tabs/Injuries";
import { Playoffs } from "./tabs/Playoffs";
import { Leaders } from "./tabs/Leaders";
import { Fixture } from "./tabs/Fixture";
import { NoMoves } from "./tabs/NoMoves";
import { WhatIf } from "./tabs/WhatIf";
import { Home } from "./tabs/Home";
import { WRAPPED, WRAPPED_YEAR } from "./flags";
import { Nav } from "./Nav";
import PAGES from "./pages.json";
import { goTo, HOME, pageFromLocation, pagePath, plainClick } from "./route";

/** "Paketlenmiş" (flags.ts): fetched on first visit. While the flag is off this whole branch
 *  is dropped at build time, so the tab's code is not even in the built site. */
function WrappedTab() {
  const [View, setView] = useState<ComponentType | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    import("./tabs/Wrapped").then((m) => setView(() => m.Wrapped)).catch((e) => setError(String(e.message || e)));
  }, []);
  return error ? <div class="error">{error}</div> : View ? <View /> : <div class="card empty">Yükleniyor…</div>;
}

const VIEWS: Record<string, ComponentType> = {
  home: Home, trade: Trade, whatif: WhatIf, fixture: Fixture, nomoves: NoMoves, power: Power, standings: Standings,
  playoffs: Playoffs, leaders: Leaders, injuries: Injuries, draft: Draft, moves: Moves,
};
// pages.json is shared with the build (one HTML file per page, with its own link preview)
const TABS: { id: string; label: string; desc?: string; view: ComponentType; special?: boolean }[] = [
  ...(WRAPPED ? [{ id: "wrapped", label: `${WRAPPED_YEAR} Paketlenmiş`, view: WrappedTab, special: true }] : []),
  ...PAGES.map((p) => ({ ...p, view: VIEWS[p.id] })),
];
/** tabs for the season on screen: power rankings use today's rosters and "Paketlenmiş" is
 *  about this year, so neither is there for old seasons */
const tabs = () => TABS.filter((t) => !((t.id === "power" || t.id === "wrapped") && store.season.archived));
const current = () => pageFromLocation(tabs().map((t) => t.id), HOME);

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(current);
  // a tab is mounted on first visit and then kept (hidden) so it does not reload or lose its state
  const [seen, setSeen] = useState<string[]>([current()]);

  useEffect(() => {
    loadLeague().then(() => { setReady(true); show(current(), "replace"); }).catch((e) => setError(e.message));
    // Back / Forward between pages
    const onPop = () => show(current());
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onPop);     // old links: /#trade
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("hashchange", onPop); };
  }, []);

  /** show a page; "push" adds it to the browser history (a click), "replace" only fixes the address */
  const show = (id: string, how: "push" | "replace" | "none" = "none") => {
    setTab(id);
    setSeen((s) => (s.includes(id) ? s : [...s, id]));
    const label = TABS.find((t) => t.id === id)?.label;
    document.title = label && id !== HOME ? `${label} · Takas Masası` : "Takas Masası";
    const want = pagePath(id, location.search);
    if (location.pathname + location.search + location.hash !== want) {
      if (how === "push") history.pushState(null, "", want);
      else history.replaceState(null, "", want);
    }
  };
  const open = (id: string) => { if (id !== tab) { show(id, "push"); window.scrollTo(0, 0); } };
  const lg = ready ? store.league : null;

  return (
    <>
      <header>
        <div class="topbar">
          <a class="brand-name" href={"/" + location.search} title="Ana sayfa" onClick={(e) => { if (plainClick(e)) { e.preventDefault(); goTo(HOME); } }}>takas<span>masası</span></a>
        </div>
        <Nav pages={ready ? tabs() : TABS} active={tab} onOpen={open} />
      </header>
      <div id="league-name">
        {!lg ? (error ? "" : "Yükleniyor…") : <>
          <span>{lg.name} (ID# {lg.key})
            {lg.synced_at && !store.season.archived ? ` · veri: ${new Date(lg.synced_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}` : ""}</span>
          {store.seasons.length > 1 && (
            <label class="me-pick">Sezon
              <select value={store.season.key} onChange={(e) => setSeason(e.currentTarget.value)}>
                {store.seasons.map((s) => <option value={s.key} key={s.key}>{s.label}</option>)}
              </select>
            </label>
          )}
          <label class="me-pick">Takımım
            <select value={lg.my_team} onChange={(e) => setMyTeam(e.currentTarget.value)}>
              {lg.teams.map((t) => <option value={t.key} key={t.key}>{t.name}</option>)}
            </select>
          </label>
        </>}
      </div>
      <main>
        {ready && store.season.archived && (
          <div class="season-banner">
            <b>{store.season.label} sezonunu görüntülüyorsun.</b> Biten bir sezon: playoff hariç normal sezon (playoff'lar Playoff sekmesinde), haftalık toplamlar Yahoo'nun resmi rakamları.
            {" "}<button class="linkish" onClick={() => setSeason("")}>Güncel sezona dön</button>
          </div>
        )}
        {error === "NO_DATA" ? <div class="card empty"><b>Henüz lig verisi yok.</b><br />Eklentiyle senkronize et, sonra bu sayfayı yenile.</div>
          : error ? <div class="error">Başlatılamadı: {error}</div>
          : ready && tabs().filter((t) => seen.includes(t.id)).map((t) => (
            <div key={t.id} class={tab === t.id ? "" : "hidden"}><t.view /></div>
          ))}
      </main>
      {ready && <ProfileHost />}
      <footer class="muted small">Saf istatistik karşılaştırması: AI yorumu yok. z-skor referansı: tüm kadrolu oyuncuların sezon ortalaması.</footer>
    </>
  );
}
