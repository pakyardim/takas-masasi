// Background service worker: runs the sync so it keeps going after the popup closes.
//
// Two kinds of job:
//
// "current": the running season, kept up to date (data/league.json). What is read, and when:
// - League basics (3 pages): every sync.
// - Rosters + averages (4 pages per team): only if the last read is older than
//   ROSTER_MAX_AGE_H hours, or the user ticked "refresh rosters".
// - A week's pairings + official totals (7 pages): skipped once the week is "final"
//   (it ended more than 2 days ago and everything about it is stored).
// - Draft results (1 page): once. Transactions: newest pages until one has nothing new.
// - League-wide player list with season averages (12 pages): once a day.
// - Today's lineups (1 page per team): every sync.
// - A day's lineups + box scores (1 page per team): read once. Only the last 2 days
//   are re-read, because Yahoo applies stat corrections to them.
//
// "history": a finished season, read once (data/history/<league id>.json). The user opens that
// season's league page on Yahoo; its path is taken from the tab's address. Read: league basics,
// final rosters with season averages, draft, every transaction, the season's player list,
// Yahoo's standings page, every week's pairings and official totals, and every regular-season
// day (1 page per team). Playoff days are not read. Anything already stored is skipped, so a
// stopped read continues where it was.
//
// Robustness:
// - Pages are read one at a time and paced from here (timers in a hidden Yahoo tab
//   get throttled by Chrome; the worker's don't).
// - Each finished day is posted to the app right away, so nothing read is lost.
// - Yahoo rate limit (HTTP 999): the sync pauses for a few minutes and resumes by itself.
// - The job is kept in chrome.storage. If Chrome stops this worker mid-sync, a
//   watchdog alarm wakes it within a minute and the job resumes where it was.
//
// chrome.storage.local:
//   sync = {running, msg, cls, at}   shown by the popup
//   job  = {mode, tabId, lid, base, server, force, yearHint, info, rl, pauseUntil}

const PAGE_DELAY_MS = 1200;          // + up to 600 ms jitter between Yahoo pages
const ROSTER_MAX_AGE_H = 6;
const POOL_MAX_AGE_H = 24;           // league-wide player list (12 pages): once a day is plenty
const POOL_PAGES = 12;               // top 300 players by current rank
const PHOTO_MAX_AGE_D = 7;           // player photos: every NBA team's list (30 requests) once a week
const NBA_TEAMS = 30;                // Yahoo's NBA team ids are 1..30
const TX_MAX_PAGES = 100;            // 25 transactions per page
const MAX_WEEKS = 30;                // an old season's weeks are found by reading until one has no matchups
const RATE_LIMIT_WAITS_MIN = [3, 6, 12, 20];
const WATCHDOG = "takas-watchdog";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const setState = (s) => chrome.storage.local.set({ sync: { ...s, at: Date.now() } });
const getJob = async () => (await chrome.storage.local.get("job")).job;
const patchJob = async (patch) => { const job = await getJob(); if (job) await chrome.storage.local.set({ job: { ...job, ...patch } }); };
let running = false;

chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m.type === "start-sync" || m.type === "start-history") {
    if (running) { reply({ ok: false, error: "Senkron zaten çalışıyor." }); return; }
    const mode = m.type === "start-history" ? "history" : "current";
    chrome.storage.local.set({ job: {
      mode, tabId: m.tabId, lid: m.lid, base: m.base || `/nba/${m.lid}`, server: m.server, force: !!m.force,
      yearHint: m.yearHint || null, info: null, extrasDone: false, scheduleDone: false, rl: 0,
    } }).then(() => run());
    reply({ ok: true });
  }
  if (m.type === "cancel-sync") {
    chrome.storage.local.remove("job").then(() => chrome.alarms.clear(WATCHDOG))
      .then(() => setState({ running: false, msg: "Senkron durduruldu. Okunan günler korunuyor." }));
    reply({ ok: true });
  }
});

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== WATCHDOG || running) return;
  const job = await getJob();
  if (!job) { chrome.alarms.clear(WATCHDOG); return; }
  if (job.pauseUntil && Date.now() < job.pauseUntil) {
    const mins = Math.ceil((job.pauseUntil - Date.now()) / 60000);
    setState({ running: true, msg: `Yahoo hız sınırı koydu (HTTP 999). ~${mins} dk sonra kaldığı yerden devam edecek…` });
    return;
  }
  run(true);
});

// ------------------------------------------------------------------ helpers

async function inTab(tabId, task, ...args) {
  const exec = async () => {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      // Serialized without closures: everything comes in via args.
      func: async (t, ...a) => {
        if (!window.__takas) return { __error: "NOT_INJECTED" };
        try { return await window.__takas[t](...a); } catch (e) { return { __error: String(e.message || e) }; }
      },
      args: [task, ...args],
    });
    return res?.result;
  };
  let out = await exec();
  if (out?.__error === "NOT_INJECTED") {        // tab was reloaded/navigated since injection
    await chrome.scripting.executeScript({ target: { tabId }, files: ["scraper.js"] });
    out = await exec();
  }
  if (out?.__error) throw new Error(out.__error);
  await sleep(PAGE_DELAY_MS + Math.random() * 600);
  return out;
}

async function post(server, path, body) {
  const r = await fetch(server + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Uygulama hatası (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

async function getJson(server, path) {
  try {
    return await (await fetch(server + path)).json();
  } catch {
    throw new Error(`Uygulamaya ulaşılamadı (${server}). Uygulama çalışıyor mu?`);
  }
}

/** First playoff week from the settings' weeks. Playoffs are the last few weeks, so a stray
 *  smaller number (e.g. "6 teams" read as a week) is ignored. */
const playoffStartOf = (ws) => {
  if (!ws?.length) return null;
  const last = Math.max(...ws);
  return Math.min(...ws.filter((w) => w >= last - 5));
};

const MIN_ROWS = 5;                  // a roster or a day's lineup lists at least this many players

/** A page came out (nearly) empty: keep its HTML in data/debug/ and stop, so a whole season is not
 *  read with a parser that does not understand the page. */
async function checkRows(tabId, server, path, n, min, what) {
  if (n >= min) return;
  const name = `${what}-${Date.now()}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  let saved = "";
  try {
    const html = await inTab(tabId, "rawPage", path);
    await post(server, "/api/history/debug", { name, html });
    saved = ` Sayfanın kopyası data/debug/${name}.html dosyasına kaydedildi; bunu geliştiriciye ilet.`;
  } catch { /* the message below still explains */ }
  throw new Error(`${what}: sayfa okunamadı (${n} oyuncu bulundu, en az ${min} bekleniyordu). Yahoo'nun eski sezon sayfası farklı olabilir.${saved}`);
}

// Yahoo game dates are US Eastern
const etDate = (offsetDays = 0) =>
  new Date(Date.now() + offsetDays * 864e5).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Transaction log, newest page first, until the first stored transaction (or the very first one). */
async function readTransactions(tabId, base, have, send, say, stats) {
  const known = new Set(have.tx_keys || []);
  const keyOf = (r) => `${r.ts}|${r.team}|${r.moves.map((m) => m.player.id).sort().join(",")}`;
  for (let page = 0; page < TX_MAX_PAGES; page++) {
    say(`Transferler okunuyor… (sayfa ${page + 1})`);
    const res = await inTab(tabId, "transactions", base, page * 25);
    const fresh = res.rows.filter((r) => !known.has(keyOf(r)));
    if (fresh.length) await send("transactions", { rows: fresh });
    stats.tx += fresh.length;
    if (!res.more) {                       // reached the very first transaction of the season
      await send("transactions", { rows: [], complete: true });
      break;
    }
    // once the whole log has been stored, stop at the first page with nothing new
    if (have.tx_complete && !fresh.length) break;
  }
}

/** League-wide player list with per-game averages for a stat view (AS_2026 ...). */
async function readPool(tabId, base, view, say, label) {
  const players = {}, averages = {};
  for (let page = 0; page < POOL_PAGES; page++) {
    say(`${label} (${page + 1}/${POOL_PAGES})`);
    const rows = await inTab(tabId, "playerPool", base, view, page * 25);
    for (const r of rows) { players[r.player.id] = r.player; averages[r.player.id] = r.line || { GP: 0 }; }
    if (rows.length < 25) break;
  }
  return { players, averages };
}

/** Player photos from every NBA team's player list (Yahoo's player card data). A failure here
 *  never stops the sync: photos are only a nicety. -> how many players got one. */
async function readPhotos(tabId, send, say) {
  const photos = {};
  try {
    for (let t = 1; t <= NBA_TEAMS; t++) {
      say(`Oyuncu fotoğrafları (${t}/${NBA_TEAMS})`);
      Object.assign(photos, await inTab(tabId, "teamHeadshots", t));
    }
  } catch (e) {
    if (/RATE_LIMIT/.test(String(e.message || e))) throw e;    // the usual pause and resume
    console.warn("photos", e);
  }
  const n = Object.keys(photos).length;
  if (n) await send("photos", { photos, synced_at: new Date().toISOString() });
  return n;
}

/** Every team's lineup and box scores for one day. Old seasons keep the NBA team shown that day
 *  (players change teams) and drop the injury tag (Yahoo shows today's tag on old pages). */
async function readDay(tabId, base, d, teamIds, progress, history) {
  const teams = {}, players = {};
  for (const [j, tid] of teamIds.entries()) {
    progress(j);
    const rows = await inTab(tabId, "teamDay", base, d, tid);
    teams[tid] = rows.map((r) => {
      if (history) {
        const { status: _status, ...p } = r.player;
        players[p.id] = { ...players[p.id], ...p };
        return { player: p.id, slot: r.slot, line: r.line, ...(p.nba_team ? { nba: p.nba_team } : {}) };
      }
      players[r.player.id] = { ...players[r.player.id], ...r.player };
      // status is the injury flag Yahoo shows that day ("O" out, "Q" questionable, ...)
      return { player: r.player.id, slot: r.slot, line: r.line, ...(r.player.status ? { status: r.player.status } : {}) };
    });
  }
  return { teams, players };
}

// ------------------------------------------------------------------ the sync

async function run(resumed = false) {
  if (running) return;
  running = true;
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20_000);
  chrome.alarms.create(WATCHDOG, { periodInMinutes: 1 });
  const job = await getJob();
  const say = (msg) => setState({ running: true, msg: (resumed ? "(kaldığı yerden) " : "") + msg });
  const stats = { pages: 0, days: 0, skippedWeeks: 0, skippedDays: 0, rosters: false, draft: 0, tx: 0, pool: 0, prev: 0 };

  try {
    await patchJob({ pauseUntil: null });
    try { await chrome.tabs.get(job.tabId); } catch { throw new Error("Yahoo sekmesi kapanmış. Ligini açıp tekrar başlat."); }
    const done = job.mode === "history" ? await runHistory(job, say, stats) : await runCurrent(job, say, stats);
    await chrome.storage.local.remove("job");
    await chrome.alarms.clear(WATCHDOG);
    await setState({ running: false, cls: "ok", msg: done });
  } catch (e) {
    if (String(e.message).includes("RATE_LIMIT")) {
      const cur = await getJob();
      const n = (cur?.rl || 0) + 1;
      if (cur && n <= RATE_LIMIT_WAITS_MIN.length) {
        const mins = RATE_LIMIT_WAITS_MIN[n - 1];
        await patchJob({ rl: n, pauseUntil: Date.now() + mins * 60000 });
        await setState({ running: true,
          msg: `Yahoo hız sınırı koydu (HTTP 999). ${mins} dk beklenip kaldığı yerden devam edilecek. Okunan günler kayıtlı.` });
        return;                                   // the watchdog alarm resumes the job
      }
      e = new Error("Yahoo hız sınırı kalkmadı. Okunan günler kayıtlı; bir saat sonra tekrar dene.");
    }
    await chrome.storage.local.remove("job");
    await chrome.alarms.clear(WATCHDOG);
    await setState({ running: false, cls: "err", msg: "Hata: " + e.message });
  } finally {
    clearInterval(keepAlive);
    running = false;
  }
}

// ------------------------------------------------------------------ the running season

async function runCurrent(job, say, stats) {
  const { tabId, lid, base, server } = job;
  const send = (kind, data) => post(server, "/api/import", { kind, data });
  const have = await getJson(server, `/api/import/status?league_id=${lid}`);
  // a different league is stored: syncing this one would replace it (the old one is moved to the
  // history). Only on purpose, with "read everything again" ticked.
  if (have.stored_league_id && have.stored_league_id !== lid && !job.force) {
    throw new Error(`Kayıtlı veri başka bir lige ait (ID ${have.stored_league_id}). Eski bir sezonu okumak için "Geçmiş sezonu oku" düğmesini kullan. ` +
      `Yeni sezona geçiyorsan "Her şeyi baştan oku" kutusunu işaretleyip tekrar başlat; kayıtlı sezon geçmişe taşınır.`);
  }
  await chrome.scripting.executeScript({ target: { tabId }, files: ["scraper.js"] });

  // 1) league basics; rosters + averages only when stale
  let info = job.info;
  if (!info) {
    say("Lig ayarları okunuyor…");
    const li = await inTab(tabId, "leagueInfo", base, null);
    const { season_view, ...basics } = li;
    const ageH = have.synced_at ? (Date.now() - Date.parse(have.synced_at)) / 36e5 : Infinity;
    if (job.force || ageH > ROSTER_MAX_AGE_H) {
      const views = { season: season_view, last30: "AL30", last14: "AL14", last7: "AL7" };
      const rosters = {}, players = {}, averages = { season: {}, last30: {}, last14: {}, last7: {} };
      for (const [i, team] of li.teams.entries()) {
        for (const [period, view] of Object.entries(views)) {
          say(`Kadro ve ortalamalar: ${team.name} (${i + 1}/${li.teams.length}) · ${period}`);
          const rows = await inTab(tabId, "teamAverages", base, team.id, view);
          if (period === "season") rosters[team.id] = rows.map((r) => r.player.id);
          for (const r of rows) {
            players[r.player.id] = { ...r.player, owner: team.id };
            averages[period][r.player.id] = r.line || { GP: 0 };
          }
        }
      }
      await send("base", { ...basics, season_view, rosters, players, averages, synced_at: new Date().toISOString() });
      stats.rosters = true;
    } else {
      await send("meta", { ...basics, season_view });
    }
    info = { teams: li.teams.map((t) => t.id), my_team: li.my_team, current_week: li.current_week, season_view };
    await patchJob({ info });
  }

  // 1b) draft (once), transaction log (only new pages), league-wide player pool (with rosters)
  if (!job.extrasDone) {
    if (!have.has_draft) {
      say("Draft sonuçları okunuyor…");
      const picks = await inTab(tabId, "draft", base);
      if (picks.length) await send("draft", { picks });
      stats.draft = picks.length;
    }
    await readTransactions(tabId, base, have, send, say, stats);
    const poolAgeH = have.pool_at ? (Date.now() - Date.parse(have.pool_at)) / 36e5 : Infinity;
    if (job.force || poolAgeH > POOL_MAX_AGE_H) {
      const { players, averages } = await readPool(tabId, base, info.season_view, say, "Oyuncu havuzu okunuyor…");
      await send("pool", { players, averages, synced_at: new Date().toISOString() });
      stats.pool = Object.keys(players).length;
    }
    const photoAgeD = have.photos_at ? (Date.now() - Date.parse(have.photos_at)) / 864e5 : Infinity;
    if (job.force || photoAgeD > PHOTO_MAX_AGE_D) stats.photos = await readPhotos(tabId, send, say);
    await patchJob({ extrasDone: true });
  }

  // 1b2) last season's per-game averages (roster players and the league pool), once per league
  if (!have.prev_done || job.force) {
    const prevView = (info.season_view || "").replace(/(\d{4})$/, (y) => String(+y - 1));
    if (/^AS_\d{4}$/.test(prevView)) {
      const averages = {}, players = {};
      for (const [i, tid] of info.teams.entries()) {
        say(`Geçen sezon ortalamaları: takım ${i + 1}/${info.teams.length}`);
        const rows = await inTab(tabId, "teamAverages", base, tid, prevView);
        for (const r of rows) { players[r.player.id] = r.player; averages[r.player.id] = r.line || { GP: 0 }; }
      }
      const pool = await readPool(tabId, base, prevView, say, "Geçen sezon oyuncu havuzu");
      for (const [id, p] of Object.entries(pool.players)) { players[id] ??= p; averages[id] ??= pool.averages[id]; }
      await send("prev_season", { season: prevView, players, averages, synced_at: new Date().toISOString() });
      stats.prev = Object.keys(averages).length;
    }
  }

  // 1c) today's lineups (who sits in IL, who is out): every sync, 1 page per team
  if (!job.scheduleDone) {
    const teams = {};
    let dates = [];
    for (const [i, tid] of info.teams.entries()) {
      say(`Güncel dizilişler okunuyor… (${i + 1}/${info.teams.length})`);
      const res = await inTab(tabId, "teamSchedule", base, tid);
      if (res.dates.length) dates = res.dates;
      teams[tid] = res.rows;
    }
    if (dates.length) await send("schedule", { dates, teams, synced_at: new Date().toISOString() });
    await patchJob({ scheduleDone: true });
  }

  // 2) weeks, day by day
  const today = etDate(0), cutoff = etDate(-2);
  const haveDates = new Set(have.dates || []);
  const finalWeeks = new Set(have.final_weeks || []);
  for (let w = 1; w <= info.current_week; w++) {
    if (!job.force && finalWeeks.has(w)) { stats.skippedWeeks++; continue; }
    say(`${w}/${info.current_week}. hafta: eşleşmeler okunuyor…`);
    const meta = await inTab(tabId, "weekMeta", base, w, info.my_team);
    const official = {};
    for (const [a, b] of meta.pairs) Object.assign(official, await inTab(tabId, "matchupTotals", base, w, a, b));
    // final: the week (and Yahoo's correction window) is over, so these totals won't change
    const final = meta.dates.length > 0 && meta.dates.every((d) => d < cutoff);
    const weekInfo = { week: w, pairs: meta.pairs, dates: meta.dates, official, final };
    await send("week", { ...weekInfo, days: {}, players: {} });

    const past = meta.dates.filter((d) => d < today);
    // keep stored days, except the last 2 (stat corrections)
    const todo = past.filter((d) => job.force || !(haveDates.has(d) && d < cutoff));
    stats.skippedDays += past.length - todo.length;
    for (const [i, d] of todo.entries()) {
      const { teams, players } = await readDay(tabId, base, d, info.teams,
        (j) => say(`${w}/${info.current_week}. hafta · gün ${i + 1}/${todo.length} (${d}) · takım ${j + 1}/${info.teams.length}`), false);
      stats.pages += info.teams.length;
      await send("week", { ...weekInfo, days: { [d]: teams }, players });
      haveDates.add(d);
      await patchJob({ rl: 0 });
    }
  }

  return `Tamam. Okunan: ${stats.pages / info.teams.length} gün${stats.rosters ? ", kadrolar ve ortalamalar" : ""}` +
    `${stats.draft ? `, draft (${stats.draft} seçim)` : ""}${stats.tx ? `, ${stats.tx} yeni transfer` : ""}${stats.pool ? `, ${stats.pool} oyunculuk havuz` : ""}${stats.prev ? `, geçen sezonun ${stats.prev} oyuncusu` : ""}` +
    `${stats.photos ? `, ${stats.photos} oyuncu fotoğrafı` : ""}.\n` +
    `Atlanan (zaten kayıtlı): ${stats.skippedWeeks} bitmiş hafta, ${stats.skippedDays} gün` +
    `${stats.rosters ? "" : `, kadrolar (son ${ROSTER_MAX_AGE_H} saatte okunmuş)`}.\nUygulamayı yenile.`;
}

// ------------------------------------------------------------------ a finished season (one time)

async function runHistory(job, say, stats) {
  const { tabId, lid, base, server } = job;
  const send = (kind, data) => post(server, "/api/history/import", { league_id: lid, kind, data });
  const stored = await getJson(server, `/api/history/status?league_id=${lid}`);
  // an app started before an update does not know which stored parts must be read again
  if (!("skipped_weeks" in stored)) {
    throw new Error("Yerel senkron uygulaması eski kodla çalışıyor. Terminalde durdur (Ctrl+C) ve yeniden başlat: .venv/bin/uvicorn backend.app:app, sonra tekrar bas.");
  }
  // "read everything again": everything counts as missing (what is read replaces what is stored)
  const have = job.force && !job.info
    ? { ...stored, has_base: false, has_draft: false, pool_at: null, dates: [], final_weeks: [], skipped_weeks: [], tx_keys: [], tx_complete: false, has_standings: false }
    : stored;
  if (have.current_league_id === lid) {
    throw new Error("Bu sayfa güncel sezonun ligi. Geçmiş bir sezon için Yahoo'da o sezonun lig sayfasını aç (sezon seçici ya da lig geçmişi), sonra tekrar bas.");
  }
  await chrome.scripting.executeScript({ target: { tabId }, files: ["scraper.js"] });

  // 1) league basics, the season's year, final rosters with season averages
  let info = job.info;
  if (!info) {
    say("Eski sezon: lig ayarları okunuyor…");
    const li = await inTab(tabId, "leagueInfo", base, job.yearHint);
    let season = li.season;
    if (!season) {                                  // the year from the first week's dates (season starts in October)
      const m1 = await inTab(tabId, "weekMeta", base, 1, li.my_team);
      const d = m1.dates[0];
      if (d) { const [y, m] = d.split("-").map(Number); season = m >= 8 ? y : y - 1; }
    }
    if (!season) throw new Error("Bu sayfanın hangi sezona ait olduğu anlaşılamadı. Eski sezonun lig ana sayfasını açıp tekrar dene.");
    if (have.current_season && season >= have.current_season) {
      throw new Error(`Bu sayfa ${season}-${String((season + 1) % 100).padStart(2, "0")} sezonu; güncel sezon geçmiş olarak okunmaz.`);
    }
    const view = `AS_${season}`;
    const { season_view: _v, season: _s, ...basics } = li;
    const lastWeek = Math.max(li.current_week, ...(li.playoff_weeks || []));
    const label = `${season}-${String((season + 1) % 100).padStart(2, "0")} sezonu`;
    if (!have.has_base) {
      const rosters = {}, players = {}, averages = { season: {} };
      for (const [i, team] of li.teams.entries()) {
        say(`${label}: son kadrolar ve sezon ortalamaları · ${team.name} (${i + 1}/${li.teams.length})`);
        const rows = await inTab(tabId, "teamAverages", base, team.id, view);
        if (i === 0) await checkRows(tabId, server, `${base}/${team.id}?stat1=AS&stat2=${view}`, rows.length, MIN_ROWS, "kadro");
        rosters[team.id] = rows.map((r) => r.player.id);
        for (const r of rows) {
          const { status: _st, ...p } = r.player;
          players[p.id] = { ...p, owner: team.id };
          averages.season[p.id] = r.line || { GP: 0 };
        }
      }
      await send("base", { ...basics, current_week: lastWeek, season, season_view: view, rosters, players, averages, synced_at: new Date().toISOString() });
      stats.rosters = true;
    } else {
      await send("meta", { ...basics, current_week: lastWeek, season, season_view: view });
    }
    info = {
      teams: li.teams.map((t) => t.id), my_team: li.my_team, season, view, label, last_week: lastWeek,
      playoff_start: playoffStartOf(li.playoff_weeks),
    };
    await patchJob({ info });
  }
  const say2 = (msg) => say(`${info.label}: ${msg}`);

  // 2) draft, every transaction, the season's player list, Yahoo's final standings
  if (!job.extrasDone) {
    if (!have.has_draft) {
      say2("draft sonuçları okunuyor…");
      const picks = await inTab(tabId, "draft", base);
      if (picks.length) await send("draft", { picks });
      stats.draft = picks.length;
    }
    await readTransactions(tabId, base, have, send, say2, stats);
    if (!have.pool_at) {
      const { players, averages } = await readPool(tabId, base, info.view, say2, "sezonun oyuncu listesi");
      await checkRows(tabId, server, `${base}/players?status=ALL&pos=P&cut_type=33&stat1=S_${info.view}&myteam=0&sort=AR&sdir=1&count=0`,
        Object.keys(players).length, 25, "oyuncu-listesi");
      for (const p of Object.values(players)) delete p.status;
      await send("pool", { players, averages, synced_at: new Date().toISOString() });
      stats.pool = Object.keys(players).length;
    }
    if (!have.has_standings) {
      say2("Yahoo puan durumu okunuyor…");
      const rows = await inTab(tabId, "standings", base);
      if (rows.length) await send("standings", { rows });
    }
    await patchJob({ extrasDone: true });
  }

  // 3) weeks: pairings and official totals; then every regular-season day
  const haveDates = new Set(have.dates || []);
  const finalWeeks = new Set(have.final_weeks || []);
  const skippedBefore = new Set(have.skipped_weeks || []);       // stored without days (as playoffs)
  const isPlayoff = (w) => info.playoff_start != null && w >= info.playoff_start;
  let weeks = 0, checked = false;
  for (let w = 1; w <= MAX_WEEKS; w++) {
    if (finalWeeks.has(w) && !(skippedBefore.has(w) && !isPlayoff(w))) { stats.skippedWeeks++; weeks++; continue; }
    say2(`${w}. hafta: eşleşmeler okunuyor…`);
    const meta = await inTab(tabId, "weekMeta", base, w, info.my_team);
    if (!meta.pairs.length) {
      if (w > info.last_week) break;              // past the last week of the season
      continue;
    }
    weeks++;
    const official = {};
    for (const [a, b] of meta.pairs) Object.assign(official, await inTab(tabId, "matchupTotals", base, w, a, b));
    const playoff = isPlayoff(w);
    // playoff days are not read: records, injuries and moves cover the regular season
    const weekInfo = { week: w, pairs: meta.pairs, dates: meta.dates, official, final: true, ...(playoff ? { days_skipped: true } : {}) };
    await send("week", { ...weekInfo, days: {}, players: {} });
    if (playoff) continue;
    const todo = meta.dates.filter((d) => !haveDates.has(d));
    for (const [i, d] of todo.entries()) {
      const { teams, players } = await readDay(tabId, base, d, info.teams,
        (j) => say2(`${w}. hafta · gün ${i + 1}/${todo.length} (${d}) · takım ${j + 1}/${info.teams.length}`), true);
      if (!checked) {                                  // the first day read: is the lineup page understood?
        const fewest = Math.min(...info.teams.map((t) => teams[t]?.length ?? 0));
        const tid = info.teams.find((t) => (teams[t]?.length ?? 0) === fewest);
        await checkRows(tabId, server, `${base}/${tid}?date=${d}`, fewest, MIN_ROWS, "gunluk-kadro");
        checked = true;
      }
      await send("week", { ...weekInfo, days: { [d]: teams }, players });
      haveDates.add(d);
      stats.days++;
      await patchJob({ rl: 0 });
    }
  }
  if (!weeks) throw new Error("Bu sezonda hiç hafta bulunamadı. Eski sezonun lig ana sayfasını açtığından emin ol.");

  return `Tamam: ${info.label} kaydedildi (${weeks} hafta). Okunan: ${stats.days} gün${stats.rosters ? ", son kadrolar" : ""}` +
    `${stats.draft ? `, draft (${stats.draft} seçim)` : ""}${stats.tx ? `, ${stats.tx} transfer` : ""}${stats.pool ? `, ${stats.pool} oyuncu` : ""}.\n` +
    `Başka bir eski sezon için o sezonun lig sayfasını açıp tekrar bas.`;
}
