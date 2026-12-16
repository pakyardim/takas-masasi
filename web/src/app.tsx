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
import { WhatIf } from "./tabs/WhatIf";
import { WRAPPED, WRAPPED_YEAR } from "./flags";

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

const TABS: { id: string; label: string; view: ComponentType; special?: boolean }[] = [
  ...(WRAPPED ? [{ id: "wrapped", label: `${WRAPPED_YEAR} Paketlenmiş`, view: WrappedTab, special: true }] : []),
  { id: "trade", label: "Takas Analizi", view: Trade },
  { id: "whatif", label: "Ya Olsaydı?", view: WhatIf },
  { id: "fixture", label: "Fikstür Şansı", view: Fixture },
  { id: "power", label: "Güç Sıralaması", view: Power },
  { id: "standings", label: "Puan Durumu", view: Standings },
  { id: "playoffs", label: "Playoff", view: Playoffs },
  { id: "leaders", label: "Kategori Liderleri", view: Leaders },
  { id: "injuries", label: "Sakatlıklar", view: Injuries },
  { id: "draft", label: "Draft", view: Draft },
  { id: "moves", label: "Transferler", view: Moves },
];
/** tabs for the season on screen: power rankings use today's rosters and "Paketlenmiş" is
 *  about this year, so neither is there for old seasons */
const tabs = () => TABS.filter((t) => !((t.id === "power" || t.id === "wrapped") && store.season.archived));
const fromHash = () => tabs().find((t) => t.id === location.hash.slice(1))?.id ?? "trade";

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(fromHash);
  // a tab is mounted on first visit and then kept (hidden) so it does not reload or lose its state
  const [seen, setSeen] = useState<string[]>([fromHash()]);

  useEffect(() => {
    loadLeague().then(() => { setReady(true); open(fromHash()); }).catch((e) => setError(e.message));
    const onHash = () => open(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const open = (id: string) => {
    setTab(id);
    setSeen((s) => (s.includes(id) ? s : [...s, id]));
    if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  };
  const lg = ready ? store.league : null;

  return (
    <>
      <header>
        <div class="topbar"><div class="brand-name">takas<span>masası</span></div></div>
        <nav>
          <span class="nav-label"><span class="ball" /> Fantasy Basketbol</span>
          {(ready ? tabs() : TABS).map((t) => (
            <button key={t.id} class={`tab${tab === t.id ? " active" : ""}${t.special ? " tab-special" : ""}`} onClick={() => open(t.id)}>{t.label}</button>
          ))}
        </nav>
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
      </header>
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
