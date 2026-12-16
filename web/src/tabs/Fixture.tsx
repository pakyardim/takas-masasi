// "Fikstür Şansı": the same weekly stats under other schedules, and how strong each team's
// real opponents were.
import { useState } from "preact/hooks";
import type { FixtureReport, FixtureRow, RankMode } from "../engine/fixture";
import { PosterButton } from "../PosterButton";
import { byHardest, fixturePoster, fixtureRuns, RANK_MODE, rankShade, recShade, share, signedTr } from "../posters";
import { api, num, rec, RES, scoreText, store } from "../store";
import { Card, Empty, ErrorBox, PageHead, RankPill, TableWrap, TeamLogo, TeamName, TeamOptions, useLoad } from "../ui";

const tone = (v: number) => (v > 0.05 ? "pos" : v < -0.05 ? "neg" : "");
const shortName = (s: string) => (s.length > 9 ? s.slice(0, 8).trimEnd() + "…" : s);

export function Fixture() {
  const { data: r, error } = useLoad(() => api<FixtureReport>("/api/fixture"));
  const [team, setTeam] = useState(store.league.my_team);
  const [mode, setMode] = useState<RankMode>("now");
  const me = r?.teams.find((t) => t.team === team) ?? r?.teams[0];
  return (
    <section>
      <PageHead title="Fikstür Şansı" sub="Haftalık istatistikler aynı kalsa, yalnızca rakiplerin sırası değişseydi lig nasıl biterdi?">
        {r?.available && me && <PosterButton name="fikstur-sansi" make={() => fixturePoster(r, me, mode)} />}
      </PageHead>
      {error ? <ErrorBox msg={error} />
        : !r ? <Empty>Yükleniyor…</Empty>
        : !r.available || !me ? <Empty>Henüz tamamlanmış bir hafta yok.</Empty>
        : <>
          <Summary r={r} mode={mode} />
          <Others r={r} />
          <div class="toolbar" style="margin-top:18px">
            <label>Takım
              <select class="team-select" value={me.team} onChange={(e) => setTeam(e.currentTarget.value)}><TeamOptions mark={{ [store.league.my_team]: " (sen)" }} /></select>
            </label>
            <label>Rakip sırası
              <select value={mode} onChange={(e) => setMode(e.currentTarget.value as RankMode)}>
                {(Object.keys(RANK_MODE) as RankMode[]).map((m) => <option value={m} key={m}>{RANK_MODE[m].label}</option>)}
              </select>
            </label>
          </div>
          <div class="luck-grid">
            <Places r={r} t={me} />
            <Opponents t={me} mode={mode} />
          </div>
          <Grid r={r} mode={mode} />
          <Swap r={r} />
        </>}
    </section>
  );
}

function Summary({ r, mode }: { r: FixtureReport; mode: RankMode }) {
  const bad = r.teams[0], good = r.teams[r.teams.length - 1], hard = byHardest(r, mode)[0];
  const line = (t: FixtureRow) => `${signedTr(t.luck)} kategori · gerçekte ${t.rank}., ortalama fikstürde ${num(t.avg_rank, 1)}.`;
  return (
    <div class="facts" style="margin-bottom:14px">
      <div class="fact"><div class="k">En şanssız fikstür</div><div class="v"><TeamName team={bad.team} /></div><div class="s">{line(bad)}</div></div>
      <div class="fact"><div class="k">En şanslı fikstür</div><div class="v"><TeamName team={good.team} /></div><div class="s">{line(good)}</div></div>
      <div class="fact"><div class="k">En zor rakipler</div><div class="v"><TeamName team={hard.team} /></div>
        <div class="s">rakip sırası ortalama {num(hard.opp[mode].avg, 1)}; eşit fikstürde {num(hard.opp[mode].expected, 1)} olurdu</div></div>
    </div>
  );
}

/** Every team: the real place against the places other schedules would have given. */
function Others({ r }: { r: FixtureReport }) {
  const me = store.league.my_team;
  return (
    <Card title="Fikstür başka türlü olsaydı">
      <p class="muted small" style="margin:-4px 0 10px">
        {r.weeks.length} haftanın istatistikleri sabit; ligin fikstüründeki yerler takımlara yeniden dağıtıldı ({fixtureRuns(r)}). En şanssız en üstte.
      </p>
      <TableWrap>
        <thead><tr><th class="l">Takım</th><th>Gerçek</th><th>Fikstür farkı</th><th>Ortalama sıra</th><th>Olağan aralık</th><th>Daha iyi sıra</th><th>Aynı</th><th>Daha kötü</th></tr></thead>
        <tbody>
          {r.teams.map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td class="l"><TeamName team={t.team} /></td>
              <td><RankPill n={t.rank} /> {rec(t.record)}</td>
              <td><b class={tone(t.luck)}>{signedTr(t.luck)}</b></td>
              <td>{num(t.avg_rank, 1)}</td>
              <td>{t.usual[0]}. – {t.usual[1]}. <span class="muted small">(uçlar {t.best_rank}. – {t.worst_rank}.)</span></td>
              <td>{share(t.better)}</td><td>{share(t.same)}</td><td>{share(t.worse)}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        <b>Fikstür farkı:</b> gerçekte aldığın kategori eksi bütün fikstürlerdeki ortalaman (beraberlik yarım). Eksi: fikstür sana kategori kaybettirdi.<br />
        <b>Olağan aralık:</b> fikstürlerin %90'ında bu sıraların arasında olurdun; uçlar, denenen en iyi ve en kötü sonuç.<br />
        <b>Daha iyi / aynı / daha kötü:</b> denenen fikstürlerin yüzde kaçında gerçek sırandan iyi, aynı ya da kötü bir yerde olurdun.<br />
        Ya Olsaydı?'daki "Şans" haftayı kazanıp kaybetmeye bakar; buradaki fark ligin gerçek ölçüsüyle, kategoriyle hesaplanır. İkisi farklı takımı gösterebilir.
      </p>
    </Card>
  );
}

/** One team's places over the schedules, as bars. */
function Places({ r, t }: { r: FixtureReport; t: FixtureRow }) {
  const max = Math.max(...t.dist);
  return (
    <Card title="Kaçıncı olurdun?">
      <p class="muted small" style="margin:-4px 0 10px">{t.name}, fikstürlerin yüzde kaçında hangi sırada olurdu. Gerçekte {t.rank}.</p>
      <div class="fx-bars">
        {t.dist.map((d, i) => (
          <div key={i} class={`fx-bar${i + 1 === t.rank ? " real" : ""}`} title={`${i + 1}. sıra: ${num(d * r.runs)} / ${num(r.runs)} fikstür`}>
            <span class="p">{i + 1}.</span>
            <span class="track"><span style={{ width: `${max ? (100 * d) / max : 0}%` }} /></span>
            <span class="v">{share(d)}{i + 1 === t.rank ? " · gerçek" : ""}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** One team: which place it met, how often and in which weeks. */
function Opponents({ t, mode }: { t: FixtureRow; mode: RankMode }) {
  const places = [...new Set(t.games.map((g) => g.rank[mode]))].sort((a, b) => a - b);
  return (
    <Card title="Kaçıncıyla kaç kez oynadın?">
      <p class="muted small" style="margin:-4px 0 10px">{t.name}; sıra: {RANK_MODE[mode].text}.</p>
      <TableWrap>
        <thead><tr><th>Sıra</th><th>Kez</th><th class="l">Haftalar (rakip ve kategori skoru)</th></tr></thead>
        <tbody>
          {places.map((p) => {
            const gs = t.games.filter((g) => g.rank[mode] === p);
            return (
              <tr key={p}>
                <td><RankPill n={p} /></td><td><b>{gs.length}</b></td>
                <td class="l fx-weeks">
                  {gs.map((g) => (
                    <span key={g.week} title={`${g.week}. hafta, ${store.teamName[g.opp]}: ${RES[g.result]} ${scoreText(g)}`}>
                      <b>{g.week}. hafta</b> {store.teamName[g.opp]} <b class={g.result === "W" ? "pos" : g.result === "L" ? "neg" : ""}>{scoreText(g)}</b>
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </Card>
  );
}

/** Every team's opponents' places, week by week. */
function Grid({ r, mode }: { r: FixtureReport; mode: RankMode }) {
  const me = store.league.my_team;
  return (
    <Card title="Kim, her hafta kaçıncıyla oynadı?">
      <p class="muted small" style="margin:-4px 0 10px">Sayı: {RANK_MODE[mode].text}. Koyu mor: güçlü rakip. En zor rakiplerle oynayan en üstte.</p>
      <TableWrap class="vs-table fx-grid">
        <thead><tr><th class="l">Takım</th>{r.weeks.map((w) => <th key={w} class="vs-head">{w}</th>)}<th>İlk 3'le</th><th>Ortalama</th><th>Zorluk</th></tr></thead>
        <tbody>
          {byHardest(r, mode).map((t) => (
            <tr key={t.team} class={t.team === me ? "me" : ""}>
              <td class="l"><TeamName team={t.team} /></td>
              {r.weeks.map((w) => {
                const g = t.games.find((x) => x.week === w);
                return g
                  ? <td key={w} class="vs-cell" style={{ background: rankShade(g.rank[mode], r.n) }} title={`${w}. hafta: ${store.teamName[g.opp]} (${g.rank[mode]}.), ${RES[g.result]} ${scoreText(g)}`}>{g.rank[mode]}</td>
                  : <td key={w} class="vs-cell muted">–</td>;
              })}
              <td>{t.games.filter((g) => g.rank[mode] <= 3).length} kez</td>
              <td>{num(t.opp[mode].avg, 1)}</td>
              <td><b class={tone(-t.opp[mode].harder)}>{signedTr(t.opp[mode].harder)}</b></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p class="muted small note">
        <b>Zorluk:</b> diğer takımların hepsiyle eşit sayıda oynasaydın çıkacak ortalama rakip sırası eksi gerçek ortalama. Artı: normalden güçlü rakiplerle oynadın.
        Takım kendisiyle oynayamadığı için birincinin rakip ortalaması zaten daha düşük sıralardan oluşur; bu fark onu da hesaba katar.
      </p>
    </Card>
  );
}

/** Two teams trade schedules: the row team's place and record. */
function Swap({ r }: { r: FixtureReport }) {
  const me = store.league.my_team;
  const order = [...r.teams].sort((a, b) => a.rank - b.rank);
  return (
    <Card title="Fikstürleri değiştirseydiniz?">
      <p class="muted small" style="margin:-4px 0 10px">
        Satırdaki takım, sütundaki takımla fikstürünü değiştirseydi kaçıncı olurdu ve kategori rekoru ne olurdu. Yeşil: gerçek sırasından iyi, kırmızı: kötü, sarı: gerçek sonuç.
      </p>
      <TableWrap class="vs-table">
        <thead><tr><th class="l">Takım</th>{order.map((t) => <th key={t.team} class="vs-head" title={t.name}><TeamLogo team={t.team} size={22} /><span>{shortName(t.name)}</span></th>)}</tr></thead>
        <tbody>
          {order.map((a) => (
            <tr key={a.team} class={a.team === me ? "me" : ""}>
              <td class="l"><TeamName team={a.team} /></td>
              {order.map((b) => {
                const c = r.swap[a.team][b.team], d = a.rank - c.rank;
                return <td key={b.team} class="vs-cell heat" style={{ background: a === b ? "var(--flip)" : d ? recShade(d > 0 ? 0.8 : 0.2) : undefined }} title={a === b ? "Gerçek sonuç" : `${a.name}, ${b.name} fikstürüyle`}>{c.rank}.<small>{rec(c.record)}</small></td>;
              })}
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </Card>
  );
}
