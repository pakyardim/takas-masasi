// "2026 Paketlenmiş": one team's calendar year, told as full-screen stories. Behind the WRAPPED
// flag (flags.ts): app.tsx loads this file only when the flag is on.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { WrappedReport } from "../engine/wrapped";
import { WRAPPED_YEAR } from "../flags";
import { PosterButton } from "../PosterButton";
import { wrappedPoster } from "../posters";
import { store } from "../store";
import { Empty, ErrorBox, PageHead, TeamOptions } from "../ui";
import { drawWrappedCard } from "../wrapped/card";
import { loadWrapped } from "../wrapped/load";
import { buildSlides } from "../wrapped/slides";
import { Stories } from "../wrapped/Stories";
import { coverage, yearIn } from "../wrapped/text";
import "../wrapped/wrapped.css";

const Y = WRAPPED_YEAR;
const TITLE = `${Y} Paketlenmiş`;
const season = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

export function Wrapped() {
  const lg = store.league;
  const [team, setTeam] = useState(lg.my_team);
  const [r, setR] = useState<WrappedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** the story on screen, or null when the stories are closed */
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setR(null); setError(null);
    loadWrapped(team, Y).then((x) => alive && setR(x)).catch((e) => alive && setError(String(e.message || e)));
    return () => { alive = false; };
  }, [team]);

  const slides = useMemo(() => (r?.available ? buildSlides(r) : []), [r]);
  const file = r ? `${Y}-paketlenmis-${r.me.name}` : "";
  return (
    <section>
      <PageHead title={TITLE} sub={`Takımının ${Y} yılı, hikâye hikâye: ${season(Y - 1)} sezonunun ikinci yarısı ve ${season(Y)} sezonunun ilk yarısı.`}>
        {r?.available && <PosterButton name={file} make={() => wrappedPoster(r)} />}
      </PageHead>
      <div class="toolbar">
        <label>Takım
          <select class="team-select" value={team} onChange={(e) => setTeam(e.currentTarget.value)}><TeamOptions mark={{ [lg.my_team]: " (sen)" }} /></select>
        </label>
      </div>
      {error ? <ErrorBox msg={error} />
        : !r ? <Empty>Paketleniyor…</Empty>
        : !r.available ? <Empty>{yearIn(Y)} bu takımın biten bir eşleşmesi yok.</Empty>
        : <>
          <div class="wr-hero">
            {r.me.logo ? <img class="pic" src={r.me.logo} alt="" /> : <span class="pic ph">{r.me.name.slice(0, 1)}</span>}
            <div>
              <div class="year">{Y}</div>
              <div class="name">Paketlenmiş</div>
              <div class="who">{r.me.name}{r.me.manager ? ` · ${r.me.manager}` : ""}</div>
              <div class="what">{r.matches.length} eşleşme · {r.seasons.map((s) => s.season).join(" + ")} · {slides.length} hikâye</div>
            </div>
            <button class="wr-play" onClick={() => setOpen(0)}>▶ İzle</button>
          </div>
          <h3>Hikâyeler</h3>
          <ol class="wr-chapters">
            {slides.map((s, i) => <li key={s.id}><button onClick={() => setOpen(i)}><span>{i + 1}</span>{s.label}</button></li>)}
          </ol>
          <p class="muted small">{coverage(r)} Dokun ya da ok tuşlarıyla ilerle; basılı tut ya da boşluk tuşuyla durdur; aşağı kaydır ya da Esc ile kapat.</p>
        </>}
      {r?.available && open != null && (
        <Stories slides={slides} start={open} title={TITLE} name={file}
          make={(k) => (k === "card" ? drawWrappedCard(r) : wrappedPoster(r))} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}
