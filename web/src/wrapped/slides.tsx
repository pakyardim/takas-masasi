// The stories of "Paketlenmiş", in order. Each one is built only when its numbers exist (no
// bench games, no transfers... -> a story that says so, or none). Words come from text.ts.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { WCat, WFinish, WMatch, WPeer, WPerson, WPlayer, WRank, WRival, WTrade, WrappedReport } from "../engine/wrapped";
import { num, photoUrl } from "../store";
import type { Slide } from "./Stories";
import {
  arrivalFrom, catValue, catWords, coverage, dayInOf, dayOf, gapText, lineParts, lineText, pctText, playerSub, rec, RESULT, score, signedNum, span, WEEKDAYS_ON, WEEKDAYS_SHORT, yearIn,
} from "./text";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up when its slide appears. */
function Num({ v, d = 0, ms = 1200, delay = 0 }: { v: number; d?: number; ms?: number; delay?: number }) {
  const [x, setX] = useState(() => (reduced() ? v : 0));
  useEffect(() => {
    if (reduced()) return setX(v);
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      setX(v * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <>{num(toward(x, v, d), d)}</>;
}
/** round toward the target, so a count never shows more than it ends on */
const toward = (x: number, v: number, d: number) => { const f = 10 ** d; return (v >= 0 ? Math.floor(x * f) : Math.ceil(x * f)) / f; };

/** Something that slides in, `d` seconds after its slide appears. */
function In({ d = 0, pop, class: c = "", children }: { d?: number; pop?: boolean; class?: string; children: ComponentChildren }) {
  return <div class={`wr-in${pop ? " wr-pop" : ""} ${c}`} style={`--d:${d}s`}>{children}</div>;
}

/** Half a basketball court, drawn faintly behind a slide. */
const Court = ({ flip }: { flip?: boolean }) => (
  <svg class={`wr-court${flip ? " flip" : ""}`} viewBox="0 0 500 470" aria-hidden="true">
    <rect x="3" y="3" width="494" height="464" rx="6" />
    <path d="M33 3 V140 A217 217 0 0 0 467 140 V3" />
    <rect x="170" y="3" width="160" height="190" />
    <circle cx="250" cy="193" r="60" />
    <circle cx="250" cy="52" r="9" />
    <path d="M220 40 H280" />
    <path d="M190 467 A60 60 0 0 1 310 467" />
  </svg>
);
const Deco = ({ flip }: { flip?: boolean }) => <><div class="wr-orb a" /><div class="wr-orb b" /><Court flip={flip} /></>;

function Logo({ p, size = "m" }: { p: WPerson | undefined; size?: "s" | "m" | "l" }) {
  if (p?.logo) return <img class={`wr-logo ${size}`} src={p.logo} alt="" />;
  return <span class={`wr-logo ${size} ph`}>{(p?.name ?? "?").slice(0, 1)}</span>;
}
function Team({ p, sub }: { p: WPerson | undefined; sub?: string }) {
  return (
    <div class="wr-team">
      <Logo p={p} />
      <div><b>{p?.name ?? "?"}</b>{sub || p?.manager ? <span>{sub ?? p?.manager}</span> : null}</div>
    </div>
  );
}
const Stat = ({ v, u, d = 0, delay = 0 }: { v: number; u: string; d?: number; delay?: number }) => (
  <div class="wr-stat"><b><Num v={v} d={d} delay={delay} /></b><span>{u}</span></div>
);
/** Where this team sits among the year's teams on one number: a dot per team, left low, right high. */
function Strip({ values, mine, d = 0, ends }: { values: number[]; mine: number; d?: number; ends?: [string, string] }) {
  const lo = Math.min(...values), hi = Math.max(...values), at = (x: number) => (hi > lo ? ((x - lo) / (hi - lo)) * 100 : 50);
  let skipped = false;   // draw this team's dot once, on top
  return (
    <div class="wr-strip" aria-hidden="true">
      {values.map((x, i) => {
        if (!skipped && Math.abs(x - mine) < 1e-9) { skipped = true; return null; }
        return <i key={i} style={{ left: `${at(x)}%`, "--d": `${d + 0.04 * i}s` }} />;
      })}
      <b style={{ left: `${at(mine)}%`, "--d": `${d + 0.5}s` }} />
      {ends && <span class="ends"><span>{ends[0]}</span><span>{ends[1]}</span></span>}
    </div>
  );
}
/** A player's picture (Yahoo's cutout, head at the top); nothing when there is none. */
function Photo({ p, size = "l" }: { p: string | null | undefined; size?: "l" | "s" }) {
  const src = photoUrl(p);
  const [ok, setOk] = useState(true);
  return src && ok ? <img class={`wr-photo ${size}`} src={src} alt="" onError={() => setOk(false)} /> : null;
}
/** A ring filled to a share, with the share inside. */
const Ring = ({ share }: { share: number }) => (
  <div class="wr-ring" style={{ "--p": `${Math.max(0, Math.min(1, share)) * 100}` }}><span>{pctText(share)}</span></div>
);
const where = (m: WMatch) => `${m.season} · ${m.round} · ${span(m.start, m.end)}`;

/** A matchup's categories, side by side: mine, the category, theirs. */
function Cats({ cats, d = 0 }: { cats: WCat[]; d?: number }) {
  return (
    <div class="wr-cats">
      <In d={d} class="wr-catrow head"><span class="mine">Sen</span><span class="lab" /><span class="theirs">Rakip</span></In>
      {cats.map((c, i) => (
        <In d={d + 0.06 * (i + 1)} class={`wr-catrow ${c.result}`} key={c.key}>
          <span class="mine">{catValue(c.key, c.mine)}</span><span class="lab">{c.label}</span><span class="theirs">{catValue(c.key, c.theirs)}</span>
        </In>
      ))}
    </div>
  );
}

export function buildSlides(r: WrappedReport): Slide[] {
  const player = (k: string | null | undefined): WPlayer | undefined => (k ? r.players.find((p) => p.key === k) : undefined);
  const who = (k: string | null | undefined) => (k ? r.persons[k] : undefined);
  const Y = r.year, inY = yearIn(Y);
  const slides: Slide[] = [];
  const add = (s: Slide | null | false | undefined) => { if (s) slides.push(s); };
  const two = r.seasons.length > 1;
  // ---- the other teams of the year
  const R = r.ranks, myKey = r.me.key;
  const peer = (k: string | undefined) => (k ? r.league.find((p) => p.person === k) : undefined);
  const teamOf = (k: string) => who(k)?.name ?? "?";
  const sideOf = (t: WTrade, k: string) => t.sides.find((x) => x.person === k);
  /** "5 Ocak'ta takasla geldi (karşı taraf: X)." for a player this team got in a trade of the year */
  const tradeIn = (k: string) => {
    const t = [...r.trades].reverse().find((x) => sideOf(x, myKey)?.players.some((q) => q.player === k));
    if (!t) return null;
    const others = t.sides.filter((x) => x.person !== myKey).map((x) => teamOf(x.person));
    return `${dayInOf(t.date, Y)} takasla geldi${others.length ? ` (karşı taraf: ${others.join(", ")})` : ""}.`;
  };
  const partial = (p: WPeer) => p.seasons.length < r.league_seasons.length;
  /** where a number stands among the year's teams, in one line: first, sharing first, or behind the leader */
  const versus = (rk: WRank | null, pick: (p: WPeer) => { name: string; num: string } | null, what: string, firstText: string) => {
    const o = peer(rk?.other), x = o && pick(o);
    if (!rk || !o || !x) return null;
    const them = `${x.name} (${teamOf(o.person)})`;
    if (rk.rank === 1 && !rk.tied) return `${firstText} En yakını ${them}: ${x.num}.`;
    if (rk.rank === 1) return `Zirveyi ${them} ile paylaşıyor: ${x.num}.`;
    return `${rk.of} takımın ${what} arasında ${rk.rank}. sırada. Zirvede ${them}: ${x.num}.`;
  };

  // ---- 1. hello
  add({
    id: "intro", label: "Giriş", theme: "intro", ms: 6000,
    view: () => <>
      <Deco />
      <div class="wr-body center">
        <In pop><Logo p={r.me} size="l" /></In>
        <In d={0.3} class="wr-kicker">{r.me.manager ? `Selam ${r.me.manager}` : r.me.name}</In>
        <In d={0.5} class="wr-mega accent">{Y}</In>
        <In d={0.7} class="wr-title">Paketlenmiş</In>
        <In d={1.1} class="wr-text">
          {two ? "İki sezonun yarısı, tek bir yıl. " : ""}{r.matches.length} eşleşme, {r.active.players} oyuncu. Hazırsan başlıyoruz.
        </In>
      </div>
      <In d={1.6} class="wr-foot">Dokun: ileri · Sol kenar: geri · Basılı tut: dur</In>
    </>,
  });

  // ---- 2. the record
  const [W, L, T] = r.record;
  add({
    id: "record", label: "Yılın karnesi", theme: "record", ms: 7500,
    view: () => <>
      <Deco flip />
      <div class="wr-body">
        <In class="wr-kicker">Yılın karnesi</In>
        <In d={0.2} class="wr-text">{inY} tam {r.matches.length} kez eşleşmeye çıktın.</In>
        <In d={0.5} class="wr-record">
          <div><b><Num v={W} delay={500} /></b><span>galibiyet</span></div>
          <div><b><Num v={L} delay={500} /></b><span>mağlubiyet</span></div>
          {T ? <div><b><Num v={T} delay={500} /></b><span>beraberlik</span></div> : null}
        </In>
        <In d={0.8} class="wr-results" aria-hidden="true">
          {r.matches.map((m, i) => <i key={i} class={`${m.result}${i && m.season !== r.matches[i - 1].season ? " gap" : ""}`} style={`--d:${0.9 + 0.035 * i}s`} />)}
        </In>
        <In d={1.1} class="wr-text">Kategori kategori: {r.cats[0]} kazandın, {r.cats[1]} kaybettin{r.cats[2] ? `, ${r.cats[2]} berabere` : ""}.</In>
        {r.streak && <In d={1.5} class="wr-chip">En uzun serin: üst üste {r.streak.n} galibiyet ({span(r.matches[r.streak.from].start, r.matches[r.streak.to].end, Y)})</In>}
        <In d={1.9} class="wr-text big">{W > L ? "Yılı artıda kapattın." : W < L ? "Rekor ekside. Ama hikâye burada bitmiyor." : "Ne artı ne eksi: tam ortada."}</In>
      </div>
    </>,
  });

  // ---- 3. the big numbers, each against the league (by the average per matchup)
  const tot = r.totals;
  const perMatch = (k: string) => r.league.filter((p) => typeof p.totals[k] === "number" && p.matches).map((p) => p.totals[k] / p.matches);
  const myPer = (k: string) => (tot[k] ?? 0) / Math.max(1, r.matches.length);
  const NUMS: [string, string][] = [["REB", "ribaund"], ["AST", "asist"], ["3PTM", "üçlük"], ["ST", "top çalma"], ["BLK", "blok"]];
  const ptsRank = R.totals.PTS;
  const ptsLine = !ptsRank ? null : ptsRank.rank === 1
    ? (ptsRank.tied ? "Eşleşme başına sayıda ligin zirvesini paylaşıyorsun." : `Eşleşme başına sayıda ligin zirvesindesin: ${ptsRank.of} takımın hepsinden fazla.`)
    : `Eşleşme başına sayıda ligde ${ptsRank.rank}. sıradasın: ${ptsRank.of} takımdan ${ptsRank.ahead} tanesini geride bıraktın.`;
  add({
    id: "numbers", label: "Büyük sayılar", theme: "numbers", ms: 10000,
    view: () => <>
      <Deco />
      <div class="wr-body dense">
        <In class="wr-kicker">Takımın {inY}</In>
        <In d={0.2} class="wr-mega"><Num v={tot.PTS ?? 0} delay={200} ms={1600} /></In>
        <In d={0.3} class="wr-title">sayı attı.</In>
        {ptsRank && <In d={0.7} class="wr-strip-row big"><Strip values={perMatch("PTS")} mine={myPer("PTS")} d={0.8} /></In>}
        {ptsLine && <In d={0.9} class="wr-text small">{ptsLine}</In>}
        <div class="wr-lgrid">
          {NUMS.map(([k, u], i) => {
            const rk = R.totals[k];
            return (
              <In d={1.2 + 0.12 * i} key={k} class="wr-lg">
                <b><Num v={tot[k] ?? 0} delay={1200 + 120 * i} /></b><span>{u}</span>
                {rk ? <Strip values={perMatch(k)} mine={myPer(k)} d={1.3 + 0.12 * i} /> : <span />}
                <em>{rk ? `${rk.rank}.` : ""}</em>
              </In>
            );
          })}
        </div>
        <In d={2} class="wr-text small">{r.active.players} farklı oyuncu, aktif kadroda {num(r.active.games)} maç.</In>
      </div>
      <In d={2.2} class="wr-foot">Her nokta bir takım: eşleşme başına ortalaması, sağda en yüksek. Parlak olan sensin; sıra da bu ortalamaya göre ({ptsRank?.of ?? r.league.length} takım).</In>
    </>,
  });

  // ---- 4. the most used player
  const used = player(r.most_used);
  if (used && r.active.games) {
    const every = Math.max(2, Math.round(r.active.games / used.games));
    const usedVs = versus(R.most_used, (o) => o.most_used && { name: o.most_used.name, num: `${o.most_used.games} maç` },
      "en çok oynattığı oyuncular", "Ligde hiçbir takım bir oyuncusunu bu kadar çok oynatmadı.");
    add({
      id: "used", label: "En çok güvendiğin oyuncu", theme: "used", ms: 8000,
      view: () => <>
        <Deco flip />
        <div class="wr-body">
          <In class="wr-kicker">En çok güvendiğin oyuncu</In>
          <In d={0.2} class="wr-text">Kadro değişti, haftalar geçti. Bir isim hep oradaydı:</In>
          {photoUrl(used.key) && <In d={0.4} pop><Photo p={used.key} /></In>}
          <In d={0.6} pop class="wr-name">{used.name}</In>
          <In d={0.75} class="wr-sub">{playerSub(used)}</In>
          <In d={1.0} class="wr-stats three">
            <Stat v={used.games} u="maç" delay={1000} />
            <Stat v={Math.round(used.minutes)} u="dakika" delay={1100} />
            <Stat v={used.days} u="gün kadronda" delay={1200} />
          </In>
          <In d={1.6} class="wr-text">Aktif kadronda oynanan her {every} maçtan biri onundu.</In>
          {tradeIn(used.key) && <In d={1.8} class="wr-text small">{tradeIn(used.key)}</In>}
          {usedVs && <In d={2.1} class="wr-chip">{usedVs}</In>}
        </div>
      </>,
    });
  }

  // ---- 5. the MVP
  const mvp = player(r.mvp);
  if (mvp) {
    const share = r.active.pts ? (mvp.totals.PTS ?? 0) / r.active.pts : 0;
    add({
      id: "mvp", label: "MVP", theme: "mvp", ms: 8500,
      view: () => <>
        <Deco />
        <div class="wr-body">
          <In class="wr-kicker">Senin {Y} MVP'n</In>
          <In d={0.2} class="wr-text">{mvp.key === used?.key ? "Hem en çok oynayan, hem en çok katkı veren. Tek kişilik orkestra:" : "Katkıda zirve ise başka bir isme ait:"}</In>
          {photoUrl(mvp.key) && <In d={0.4} pop><Photo p={mvp.key} /></In>}
          <In d={0.6} pop class="wr-name accent">{mvp.name}</In>
          <In d={0.75} class="wr-sub">{playerSub(mvp)} · {mvp.games} maç</In>
          <In d={1.0} class="wr-stats">
            <Stat v={mvp.totals.PTS ?? 0} u="sayı" delay={1000} />
            <Stat v={mvp.totals.REB ?? 0} u="ribaund" delay={1100} />
            <Stat v={mvp.totals.AST ?? 0} u="asist" delay={1200} />
            <Stat v={mvp.totals["3PTM"] ?? 0} u="üçlük" delay={1300} />
            <Stat v={mvp.totals.ST ?? 0} u="top çalma" delay={1400} />
            <Stat v={mvp.totals.BLK ?? 0} u="blok" delay={1500} />
          </In>
          <In d={1.8} class="wr-share"><Ring share={share} /><span>Aktif kadronun attığı sayıların bu kadarı onun.</span></In>
          {tradeIn(mvp.key) && <In d={2.0} class="wr-chip">{tradeIn(mvp.key)}</In>}
        </div>
        <In d={2.2} class="wr-foot">Katkı: aktif kadrodayken ürettiği değer (yedek seviyesinin üstündeki z-skor toplamı).</In>
      </>,
    });
  }

  // ---- 5b. every team's MVP, side by side
  const mr = R.mvp, myMvp = peer(myKey)?.mvp, mro = peer(mr?.other);
  if (mvp && mr && myMvp && mro?.mvp) {
    const all = r.league.filter((p) => p.mvp).sort((a, b) => b.mvp!.value - a.mvp!.value);
    // room for 11 rows: past that, the first 10 and this team
    const shown = all.length <= 11 ? all : [...all.slice(0, 10), ...(all.slice(0, 10).some((p) => p.person === myKey) ? [all[10]] : all.filter((p) => p.person === myKey))];
    const placeOf = (p: WPeer) => 1 + all.filter((q) => q.mvp!.value > p.mvp!.value + 1e-9).length;
    const mostGames = all.every((p) => p.person === myKey || p.mvp!.games < myMvp.games);
    const them = `${mro.mvp.name} (${teamOf(mro.person)})`;
    const head = mr.rank === 1 ? (mr.tied ? "Ligin en iyi MVP'si unvanı paylaşılıyor." : "Ligin en iyi MVP'si senin.") : `Ligin ${mr.of} MVP'si arasında seninki ${mr.rank}. sırada.`;
    const detail = (mr.rank === 1 && !mr.tied ? `İkinci sıradaki ${them} ${num(mr.gap, 1)} geride.`
      : mr.rank === 1 ? `${them} ile aynı değerde.`
      : `Zirvede ${them}: seninkinden ${num(-mr.gap, 1)} fazla.`)
      + (mostGames ? ` ${mr.rank === 1 ? "Üstelik" : "Ama"} en çok maça çıkan MVP seninki: ${myMvp.games} maç.` : "");
    const anyPartial = shown.some(partial);
    add({
      id: "mvps", label: "Ligin MVP'leri", theme: "mvps", ms: 11000,
      view: () => <>
        <Deco flip />
        <div class="wr-body dense">
          <In class="wr-kicker">Ligin MVP'leri</In>
          <In d={0.2} class="wr-text mid">{head}</In>
          <In d={0.4} class="wr-text small">{detail}</In>
          <div class="wr-league">
            <In d={0.6} class="wr-lrow head"><span /><span>Takım ve MVP'si</span><span>Değer</span><span>Fark</span></In>
            {shown.map((p, i) => {
              const diff = myMvp.value - p.mvp!.value, me = p.person === myKey;
              return (
                <In d={0.7 + 0.06 * i} key={p.person} class={`wr-lrow${me ? " me" : ""}`}>
                  <span class="rank">{placeOf(p)}</span>
                  <span class="who"><Logo p={who(p.person)} size="s" />
                    <span><b>{p.mvp!.name}</b><i><span>{teamOf(p.person)}</span>{partial(p) && <em>{p.seasons.join(", ")}</em>}</i></span></span>
                  <span class="val">{signedNum(p.mvp!.value)}</span>
                  <span class={`diff${me ? "" : diff > 0 ? " up" : diff < 0 ? " down" : ""}`}>{me ? "sen" : signedNum(diff)}</span>
                </In>
              );
            })}
          </div>
        </div>
        <In d={1.8} class="wr-foot">Fark: senin MVP'n o MVP'den bu kadar önde (+) ya da geride (−).{anyPartial ? " Sezon etiketi olan takım, yılın yalnızca o sezonunda oynadı." : ""}</In>
      </>,
    });
  }

  // ---- 6. the top five
  const top = r.players.filter((p) => p.games > 0).slice(0, 5);
  if (top.length >= 3) {
    const max = Math.max(...top.map((p) => p.value), 1e-9);
    const t5 = R.top5, t5o = peer(t5?.other), t5v = top.reduce((a, p) => a + p.value, 0);
    const topVs = t5 && t5o && (t5.rank === 1 && !t5.tied
      ? `Bu beşin toplam değeri ${signedNum(t5v)}: ligin en güçlü beşlisi. En yakını ${teamOf(t5o.person)}: ${signedNum(t5o.top5)}.`
      : `Bu beşin toplam değeri ${signedNum(t5v)}: ${t5.of} takım arasında ${t5.rank}. sırada. Zirvede ${teamOf(t5o.person)}: ${signedNum(t5o.top5)}.`);
    add({
      id: "top", label: "Yılın beşlisi", theme: "top", ms: 9000,
      view: () => <>
        <Deco flip />
        <div class="wr-body">
          <In class="wr-kicker">Yılın beşlisi</In>
          <In d={0.2} class="wr-title">En çok katkı verenler</In>
          <ol class="wr-list">
            {top.map((p, i) => (
              <li class="wr-in" style={`--d:${0.5 + 0.25 * i}s`} key={p.key}>
                <span class="rank">{i + 1}</span>
                <span class="nm"><b class="wr-with-photo"><Photo p={p.key} size="s" /><span class="cut">{p.name}</span></b><span>{p.games} maç · {num(p.totals.PTS ?? 0)} sayı</span>
                  <i class="bar" style={`--w:${Math.max(4, (100 * Math.max(0, p.value)) / max)}%`} /></span>
                <span class="val">{signedNum(p.value)}</span>
              </li>
            ))}
          </ol>
          {topVs && <In d={1.9} class="wr-text">{topVs}</In>}
          {t5 && <In d={2.1} class="wr-strip-row"><Strip values={r.league.filter((p) => p.mvp).map((p) => p.top5)} mine={peer(myKey)?.top5 ?? 0} d={2.2} ends={["ligin en düşük beşlisi", "en yükseği"]} /></In>}
        </div>
        <In d={2.3} class="wr-foot">Sıra ve sağdaki sayı: aktif kadrodayken ürettikleri değer.</In>
      </>,
    });
  }

  // ---- 7. the game of the year
  const bg = r.best_game, bgp = player(bg?.player);
  if (bg && bgp) {
    const m = bg.match != null ? r.matches[bg.match] : null;
    const rest = lineParts(bg.line).slice(1);
    const gameVs = versus(R.best_game, (o) => o.best_game && { name: o.best_game.name, num: lineText(o.best_game.line, 3) },
      "en iyi maçları", "Ligde yılın en iyi tek maçı da bu.");
    add({
      id: "game", label: "Yılın performansı", theme: "game", ms: 8000,
      view: () => <>
        <Deco />
        <div class="wr-body">
          <In class="wr-kicker">Yılın performansı</In>
          <In d={0.2} class="wr-text wr-with-photo"><Photo p={bgp.key} size="s" /><span>{dayInOf(bg.date, Y)} {bgp.name} sahneyi aldı:</span></In>
          <In d={0.5} class="wr-mega accent"><Num v={bg.line.PTS ?? 0} delay={500} /></In>
          <In d={0.6} class="wr-title">sayı</In>
          <In d={0.9} class="wr-stats">
            {rest.map((p, i) => <Stat key={p.u} v={p.v} u={p.u} delay={900 + 100 * i} />)}
            {bg.line.FGA ? <div class="wr-stat"><b>{bg.line.FGM ?? 0}/{bg.line.FGA}</b><span>şut</span></div> : null}
          </In>
          {m && <In d={1.6} class="wr-text">O hafta: {who(m.opp)?.name} karşısında {score(m.score)} {RESULT[m.result]}.</In>}
          {tradeIn(bgp.key) && <In d={1.8} class="wr-text small">{bgp.name} {tradeIn(bgp.key)}</In>}
          {gameVs && <In d={2.1} class="wr-chip">{gameVs}</In>}
        </div>
        {m && <In d={2} class="wr-foot">{where(m)}</In>}
      </>,
    });
  }

  // ---- 8. the bench
  const bench = r.bench, bbp = player(bench.best?.player), most = bench.most ? player(bench.most.player) : undefined;
  // fewer points left on the bench is the better end, so this one counts from the bottom
  const bp = R.bench_pts, bpo = peer(bp?.other);
  const benchVs = bp && bpo && (bp.behind === 0 && !bp.tied
    ? `Ligde kulübede en çok sayı bırakan takım sensin. İkinci ${teamOf(bpo.person)}: ${num(bpo.bench_pts)} sayı.`
    : bp.ahead === 0 && !bp.tied
      ? `Ligde kulübede en az sayı bırakan takım sensin. En çok ${teamOf(bpo.person)} bıraktı: ${num(bpo.bench_pts)} sayı.`
      : `Kulübede en az sayı bırakan ${bp.ahead + 1}. takım sensin (${bp.of} takım). En çok ${teamOf(bpo.person)} bıraktı: ${num(bpo.bench_pts)} sayı.`);
  add({
    id: "bench", label: "Yedek kulübesi", theme: "bench", ms: 8500,
    view: () => <>
      <Deco flip />
      <div class="wr-body">
        <In class="wr-kicker">Yedek kulübesi</In>
        {!bench.games ? <>
          <In d={0.3} class="wr-mega accent">0</In>
          <In d={0.6} class="wr-text big">Yedekteyken oynanan tek bir maç bile yok. Kadroyu her gün tam kurdun.</In>
        </> : <>
          <In d={0.2} class="wr-text">Herkes aynı anda oynayamaz.</In>
          <In d={0.5} class="wr-mega accent"><Num v={bench.pts} delay={500} /></In>
          <In d={0.6} class="wr-title">sayı kulübede kaldı.</In>
          <In d={1.0} class="wr-text">
            Yedekteyken {bench.games} maç oynandı. {bench.pts / Math.max(1, r.active.pts) < 0.05
              ? `Aktif kadronun attığı ${num(r.active.pts)} sayının yanında devede kulak.`
              : `Aktif kadronun attığı sayıların ${pctText(bench.pts / Math.max(1, r.active.pts))} kadarı.`}
          </In>
          {bench.best && bbp && <In d={1.6} class="wr-chip">En acısı: {dayInOf(bench.best.date, Y)} {bbp.name} yedekteyken {lineText(bench.best.line, 3)} yaptı.</In>}
          {most && bench.most!.games >= 3 && <In d={2.1} class="wr-text">Kulübenin müdavimi: {most.name}, {bench.most!.games} maçını yedekte geçirdi.</In>}
          {benchVs && <In d={2.5} class="wr-text">{benchVs}</In>}
          {bp && <In d={2.7} class="wr-strip-row"><Strip values={r.league.filter((p) => p.mvp).map((p) => p.bench_pts)} mine={bench.pts} d={2.8} ends={["kulübede en az sayı", "en çok"]} /></In>}
        </>}
      </div>
    </>,
  });

  // ---- 9. moves
  const mv = r.moves, arrived = player(mv.best?.player);
  // the busiest day and weekday, only when there is a pattern to tell (more than one move)
  const bz = mv.busiest && mv.busiest.adds + mv.busiest.drops > 1 ? mv.busiest : null;
  const busy = [
    bz && `En hareketli günün ${dayOf(bz.date, Y)}: ${[bz.adds && `${bz.adds} ekleme`, bz.drops && `${bz.drops} bırakma`].filter(Boolean).join(", ")}.`,
    mv.weekday && mv.weekday.of > 2 && `En çok ${WEEKDAYS_ON[mv.weekday.day]} hamle yaptın: ${mv.weekday.of} hamlenin ${mv.weekday.moves} tanesi.`,
  ].filter(Boolean).join(" ");
  const movesVs = versus(R.best_arrival, (o) => o.best_arrival && { name: o.best_arrival.name, num: `${signedNum(o.best_arrival.value)} değer` },
    "en iyi transferleri", "Ligin en iyi transferi de bu.");
  add({
    id: "moves", label: "Yılın transferi", theme: "moves", ms: 9500,
    view: () => <>
      <Deco />
      <div class="wr-body">
        <In class="wr-kicker">Yılın transferi</In>
        {!mv.adds && !mv.trades ? <>
          <In d={0.3} class="wr-mega accent">0</In>
          <In d={0.6} class="wr-text big">{inY} kadroya hiç dokunmadın. Sadakat ödülü senin.</In>
        </> : <>
          <In d={0.2} class="wr-text">{inY} {mv.adds} oyuncu ekledin, {mv.drops} oyuncu bıraktın{mv.trades ? `, ${mv.trades} takas yaptın` : ""}.</In>
          {mv.rank && <In d={0.5} class="wr-chip">{mv.rank === 1 ? "Ligin en hareketli menajeri sendin." : `Eklemede ligde ${mv.rank}. sıradasın (${mv.of} menajer).`}</In>}
          {busy && <In d={0.7} class="wr-text small">{busy}</In>}
          {mv.weekday && mv.weekday.of > 2 && <In d={0.8} class="wr-week" aria-hidden="true">
            {mv.weekday.all.map((n, i) => (
              <div key={i} class={i === mv.weekday!.day ? "top" : ""}>
                <i style={{ height: `${(n / Math.max(...mv.weekday!.all)) * 100}%`, "--d": `${0.9 + 0.06 * i}s` }} /><span>{WEEKDAYS_SHORT[i]}</span>
              </div>
            ))}
          </In>}
          {mv.best && arrived ? <>
            <In d={0.9} class="wr-text">Gelenler içinde en çok katkı veren:</In>
            <In d={1.2} pop class="wr-name accent wr-with-photo"><Photo p={arrived.key} size="s" /><span>{arrived.name}</span></In>
            <In d={1.4} class="wr-sub">{dayOf(mv.best.date, Y)}: {arrivalFrom(mv.best)} geldi</In>
            <In d={1.6} class="wr-stats three">
              <Stat v={mv.best.games} u="maç" delay={1600} />
              <Stat v={mv.best.pts} u="sayı" delay={1700} />
              <div class="wr-stat"><b>{signedNum(mv.best.value)}</b><span>değer</span></div>
            </In>
            {movesVs && <In d={2.1} class="wr-chip">{movesVs}</In>}
          </> : <In d={0.9} class="wr-text">Gelenler bu yıl aktif kadroda sahaya çıkmadı.</In>}
        </>}
      </div>
    </>,
  });

  // ---- 9b. the trade of the year: this team's, or the league's when it made none
  const myT = r.my_trade != null ? r.trades[r.my_trade] : null, lgT = r.league_trade != null ? r.trades[r.league_trade] : null;
  const shownT = myT ?? lgT;
  if (shownT) {
    const mineN = r.trades.filter((t) => sideOf(t, myKey)).length;
    const sides = myT ? [sideOf(myT, myKey)!, ...myT.sides.filter((x) => x.person !== myKey)] : [...shownT.sides].sort((a, b) => b.value - a.value);
    const partners = sides.filter((x) => x.person !== myKey).map((x) => teamOf(x.person)).join(", ");
    const mySide = myT ? sides[0] : null, others = sides.slice(myT ? 1 : 0);
    const diff = mySide && others.length === 1 ? mySide.value - others[0].value : null;
    const spread = (t: WTrade) => Math.max(...t.sides.map((x) => x.value)) - Math.min(...t.sides.map((x) => x.value));
    add({
      id: "trade", label: myT ? "Yılın takası" : "Ligin yılın takası", theme: "trade", ms: 10000,
      view: () => <>
        <Deco flip />
        <div class="wr-body dense">
          <In class="wr-kicker">{myT ? "Yılın takası" : "Ligin yılın takası"}</In>
          <In d={0.2} class="wr-text">{myT
            ? `${dayInOf(myT.date, Y)} ${partners} ile takas yaptın.${mineN > 1 ? ` Yılın ${mineN} takasından, iki taraf arasındaki farkın en büyük olduğu bu.` : ""}`
            : `${inY} takas yapmadın. Ligde iki taraf arasındaki farkın en büyük olduğu takas ${dayOf(shownT.date, Y)} tarihliydi:`}</In>
          <div class="wr-trade">
            {sides.map((x, i) => (
              <In d={0.5 + 0.3 * i} key={x.person} class={`wr-tside${x.person === myKey ? " me" : ""}`}>
                <h4><Logo p={who(x.person)} size="s" /><span>{x.person === myKey ? "Sana gelenler" : `${teamOf(x.person)} aldı`}</span><em class={x.value > 0.05 ? "up" : x.value < -0.05 ? "down" : ""}>{signedNum(x.value)}</em></h4>
                {x.players.slice(0, 4).map((q) => (
                  <div class="row" key={q.player}><b>{q.name}</b><span>{q.games} maç</span><span class="v">{signedNum(q.value)}</span></div>
                ))}
                {x.players.length > 4 && <div class="row more">+{x.players.length - 4} oyuncu daha</div>}
              </In>
            ))}
          </div>
          {diff != null && <In d={1.4} class="wr-chip">{Math.abs(diff) < 0.05 ? "Şimdiye kadar iki taraf da aynı değeri aldı."
            : diff > 0 ? `Şimdiye kadar fark senin lehine: ${num(diff, 1)} değer.` : `Şimdiye kadar fark ${partners} lehine: ${num(-diff, 1)} değer.`}</In>}
          {myT && lgT && lgT !== myT && <In d={1.7} class="wr-text small">Ligin yılın takası: {lgT.sides.map((x) => teamOf(x.person)).join(" – ")}, {dayOf(lgT.date, Y)}. Taraflar arasındaki fark {num(spread(lgT), 1)} değer.</In>}
        </div>
        <In d={2} class="wr-foot">Değer: oyuncunun takastan sonra yeni takımının aktif kadrosunda, takımdan ayrılana kadar ürettiği değer.</In>
      </>,
    });
  }

  // ---- 10. category identity
  if (r.categories.length >= 2) {
    const best = r.categories[0], worst = r.categories[r.categories.length - 1];
    const bw = catWords(best.key, best.label), ww = catWords(worst.key, worst.label);
    add({
      id: "cats", label: "Kategori kimliğin", theme: "cats", ms: 9500,
      view: () => <>
        <Deco flip />
        <div class="wr-body">
          <In class="wr-kicker">Kategori kimliğin</In>
          <In d={0.3} pop class="wr-name accent">{bw.title}</In>
          <In d={0.6} class="wr-text">{bw.name}: {best.rec[0]} galibiyet, {best.rec[1]} mağlubiyet. Yılın en güvenilir kategorisi.</In>
          <div class="wr-bars-list">
            {r.categories.map((c, i) => (
              <In d={0.9 + 0.08 * i} key={c.key} class={`wr-cbar${i === 0 ? " best" : i === r.categories.length - 1 ? " worst" : ""}`}>
                <span class="lab">{c.label}</span>
                <span class="track"><i style={`--w:${Math.max(3, c.pct * 100)}%`} /></span>
                <span class="rec">{rec(c.rec)}</span>
              </In>
            ))}
          </div>
          <In d={1.9} class="wr-text">Seni en çok uğraştıran: {ww.name.toLocaleLowerCase("tr")} ({rec(worst.rec)}).</In>
        </div>
      </>,
    });
  }

  // ---- 11. the biggest win
  const bigW = r.biggest_win != null ? r.matches[r.biggest_win] : null;
  if (bigW) {
    add({
      id: "win", label: "En fark attığın maç", theme: "win", ms: 9500,
      view: () => <>
        <Deco />
        <div class="wr-body">
          <In class="wr-kicker">En fark attığın maç</In>
          <In d={0.3} pop class="wr-mega">{score(bigW.score)}</In>
          <In d={0.6}><Team p={who(bigW.opp)} sub={where(bigW)} /></In>
          <Cats cats={bigW.cats} d={0.9} />
          <In d={1.8} class="wr-text">{r.same_margin > 1 ? `Bu skoru yıl içinde ${r.same_margin} kez yaptın; en ezicisi buydu.` : "Yılın en net galibiyeti."}</In>
        </div>
      </>,
    });
  }

  // ---- 12. the heartbreak
  const hb = r.heartbreak != null ? r.matches[r.heartbreak] : null, close = r.closest;
  add({
    id: "heart", label: "Kalbini kıran hafta", theme: "heart", ms: 9000,
    view: () => <>
      <Deco flip />
      <div class="wr-body">
        <In class="wr-kicker">Kalbini kıran hafta</In>
        {!hb ? <>
          <In d={0.3} class="wr-mega">Yok.</In>
          <In d={0.6} class="wr-text big">{inY} tek bir eşleşme bile kaybetmedin.</In>
        </> : <>
          <In d={0.3} pop class="wr-mega">{score(hb.score)}</In>
          <In d={0.6}><Team p={who(hb.opp)} sub={where(hb)} /></In>
          <In d={1.0} class="wr-text big">{hb.score.L - hb.score.W === 1 ? "Tek bir kategori. Hepsi bu." : "Yılın en yakın mağlubiyeti."}{hb.kind !== "regular" ? " Üstelik bir playoff maçıydı." : ""}</In>
          {close && <In d={1.5} class="wr-close">
            <span>{catWords(close.key, close.label).name}</span>
            <b>{catValue(close.key, close.mine)} <i>–</i> {catValue(close.key, close.theirs)}</b>
            <span>Fark: yalnızca {gapText(close)}{close.key === "TO" ? " fazla" : ""}.</span>
          </In>}
        </>}
      </div>
    </>,
  });

  // ---- 13. rivals
  const rival = (x: WRival, kind: "nemesis" | "favorite", d: number) => (
    <In d={d} class={`wr-rival ${kind}`}>
      <div class="wr-kicker">{kind === "nemesis" ? "Baş belan" : "Favori rakibin"}</div>
      <Team p={who(x.opp)} />
      <p>{x.games > 1 ? `${x.games} kez karşılaştınız: ` : "Tek karşılaşma: "}{x.rec[0]} galibiyet, {x.rec[1]} mağlubiyet{x.rec[2] ? `, ${x.rec[2]} beraberlik` : ""}. Kategoride {rec(x.cats)}.</p>
    </In>
  );
  if (r.nemesis || r.favorite) {
    add({
      id: "rivals", label: "Baş belan ve favori rakibin", theme: "rivals", ms: 9500,
      view: () => <>
        <div class="wr-body split">
          {r.nemesis && rival(r.nemesis, "nemesis", 0.2)}
          {r.favorite && rival(r.favorite, "favorite", r.nemesis ? 1.2 : 0.2)}
        </div>
      </>,
    });
  }

  // ---- 14. how the seasons ended
  if (r.finishes.length) {
    add({
      id: "seasons", label: "Sezon sonuçları", theme: "seasons", ms: 9500,
      view: () => <>
        <Deco flip />
        <div class="wr-body">
          <In class="wr-kicker">{two ? "İki sezon, tek yıl" : "Sezon"}</In>
          {r.finishes.map((f, i) => <Finish f={f} d={0.3 + 0.9 * i} key={f.season} who={who} />)}
        </div>
      </>,
    });
  }

  // ---- 15. luck
  const lk = r.luck;
  if (lk) {
    add({
      id: "luck", label: "Fikstür şansı", theme: "luck", ms: 8500,
      view: () => <>
        <Deco />
        <div class="wr-body">
          <In class="wr-kicker">Fikstür şansı</In>
          <In d={0.3} pop class="wr-mega">{signedNum(lk.value)}</In>
          <In d={0.4} class="wr-title">galibiyet</In>
          <In d={0.9} class="wr-text big">{lk.value > 0.25 ? "Kura senden yanaydı: her hafta herkesle oynasaydın daha az galibiyetin olurdu."
            : lk.value < -0.25 ? "Kura sana küstü: her hafta herkesle oynasaydın daha çok galibiyetin olurdu."
            : "Ne şanslı ne şanssız: tam hak ettiğin kadar."}</In>
          {lk.sweeps > 0 && <In d={1.5} class="wr-chip">{lk.sweeps} haftada ligdeki herkesi yenecek bir takım çıkardın.</In>}
        </div>
        <In d={2} class="wr-foot">Şans: gerçek sonuç eksi o hafta yenebileceğin takımların oranı; yılın {lk.weeks} normal sezon haftası.</In>
      </>,
    });
  }

  // ---- 16. the summary, to share
  const tiles: [string, string][] = [
    ["Rekor", rec(r.record)],
    ["MVP", mvp?.name ?? "–"],
    ["En çok oynayan", used?.name ?? "–"],
    ["En fark", bigW ? score(bigW.score) : "–"],
    ["Kimlik", r.categories[0] ? catWords(r.categories[0].key, r.categories[0].label).title : "–"],
    mv.best && arrived ? ["Yılın transferi", arrived.name] : ["Fikstür şansı", lk ? signedNum(lk.value) : "–"],
  ];
  add({
    id: "end", label: "Özet", theme: "end", ms: 12000,
    view: (c) => <>
      <Deco flip />
      <div class="wr-body">
        <In class="wr-kicker">{Y} Paketlenmiş</In>
        <In d={0.2}><Team p={r.me} sub={r.seasons.map((s) => s.season).join(" + ")} /></In>
        <div class="wr-summary">
          {tiles.map(([k, v], i) => <In d={0.4 + 0.1 * i} key={k}><span>{k}</span><b>{v}</b></In>)}
        </div>
        <In d={1.2} class="wr-actions">
          <button class="wr-btn" disabled={c.busy} onClick={() => c.share("card")}>{c.busy ? "Hazırlanıyor…" : "Hikâye görseli"}</button>
          <button class="wr-btn ghost" disabled={c.busy} onClick={() => c.share("poster")}>Özet görseli</button>
          <button class="wr-btn ghost" onClick={c.restart}>Baştan izle</button>
        </In>
      </div>
      <In d={1.6} class="wr-foot">{coverage(r)}</In>
    </>,
  });
  return slides;
}

function Finish({ f, d, who }: { f: WFinish; d: number; who: (k: string) => WPerson | undefined }) {
  const head = f.kind === "now" ? `Yıl biterken ${f.n} takım arasında` : f.kind === "regular" ? "Normal sezonu bitirdiğin sıra" : `${f.n} takım arasında son sıran`;
  return (
    <In d={d} class={`wr-finish${f.champion ? " champ" : ""}`}>
      <div class="top"><span class="season">{f.season}</span>{f.champion && <span class="badge">Şampiyon</span>}</div>
      <div class="row">
        <b class="place">{f.place ?? "–"}.</b>
        <div>
          <span>{head}</span>
          <span class="muted">{f.kind === "final" && f.seed ? `Normal sezon: ${f.seed}. · ` : ""}kategoride {rec(f.record)}</span>
        </div>
      </div>
      {f.path.length > 0 && (
        <div class="path">
          {f.path.map((p) => <span key={p.round} class={p.result}>{p.round}: {score(p.score)} · {who(p.opp)?.name ?? "?"}</span>)}
        </div>
      )}
    </In>
  );
}
