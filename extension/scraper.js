// Runs inside a basketball.fantasysports.yahoo.com tab (injected by background.js).
// It only reads (GET) pages you can already see while signed in, parses them,
// and hands plain JSON back to the extension. It never clicks or submits anything.
//
// Every task takes `base`, the league's path on Yahoo: "/nba/56909" for the running season,
// or whatever path an old season's page has (taken from the address of the open tab, so the
// exact format of Yahoo's archive addresses does not matter here).
(() => {
  // No "already injected" guard: re-injecting after an extension update must
  // replace the old functions in this tab.

  // Pacing between pages is done by background.js (timers in a hidden tab get
  // throttled by Chrome, the worker's don't). Here we only guard each request
  // with a timeout and a couple of retries so one hung request can't stall the sync.
  async function get(path) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetch(path, { credentials: "include", signal: AbortSignal.timeout(20000) });
        if (r.url.includes("login.yahoo.com")) throw new Error("LOGIN");
        // 999 / 429 = Yahoo rate limit. Don't retry here; background.js pauses the whole sync.
        if (r.status === 999 || r.status === 429) throw new Error("RATE_LIMIT");
        if (!r.ok) throw new Error(`${path} -> HTTP ${r.status}`);
        const doc = new DOMParser().parseFromString(await r.text(), "text/html");
        if (doc.querySelector('form[action*="login.yahoo.com"]')) throw new Error("LOGIN");
        return doc;
      } catch (e) {
        if (e.message === "LOGIN") throw new Error("Yahoo oturumu kapalı. Yahoo'ya giriş yapıp tekrar dene.");
        if (e.message === "RATE_LIMIT") throw e;
        lastErr = e;
      }
    }
    throw new Error(`${path} okunamadı: ${lastErr?.message || lastErr}`);
  }

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  /** the league's numeric id: the last number of its path */
  const lidOf = (base) => (base.match(/(\d+)\/?$/) || [])[1];
  /** matches a link to one of the league's teams, ".../<lid>/<team>" (relative or absolute) */
  const teamLink = (base) => new RegExp(`/${lidOf(base)}/(\\d+)$`);

  // ------------------------------------------------------------ table parsing
  const STAT_COLS = {
    "FGM/A": ["FGM", "FGA"], "FTM/A": ["FTM", "FTA"], "3PTM/A": ["3PTM", "3PTA"],
    "3PTM": "3PTM", PTS: "PTS", REB: "REB", OREB: "OREB", DREB: "DREB", AST: "AST", ST: "ST",
    BLK: "BLK", TO: "TO", "GP": "GP", "MIN": "MIN", "MPG": "MIN", "A/T": null, "DD": "DD", "TD": "TD",
  };

  function headerMap(table) {
    const hdr = [...table.rows].find((r) => [...r.cells].some((c) => /^Players?$/.test(clean(c.innerText))));
    if (!hdr) return null;
    // map header label -> visual column index (colspan-aware: other managers'
    // pages have a 2-column "Action" header)
    const map = {};
    let col = 0;
    for (const c of hdr.cells) {
      const t = clean(c.innerText).replace(/\*$/, "");
      if (/^Players?$/.test(t)) map.player = col;
      else if (t === "Pos") map.pos = map.pos ?? col;
      else if (t in STAT_COLS && STAT_COLS[t]) map[t] = col;
      col += c.colSpan || 1;
    }
    return { row: hdr, map };
  }

  /** cell at a visual column index, honoring colspans */
  function cellAt(row, idx) {
    let col = 0;
    for (const c of row.cells) {
      if (col === idx) return c;
      col += c.colSpan || 1;
      if (col > idx) return null;
    }
    return null;
  }

  function num(s) {
    s = clean(s);
    if (!s || s === "-") return null;
    if (/^\d+:\d+$/.test(s)) { const [m, sec] = s.split(":"); return +m + sec / 60; }
    const v = parseFloat(s.replace(/^\./, "0."));
    return Number.isFinite(v) ? v : null;
  }

  // links next to a player's name that are not his name ("Video Forecast", "News", "Notes", ...)
  const NOT_A_NAME = /^(video|forecast|video forecast|news|notes?|player notes?|no new player notes|new player note|add|drop|trade|watch|-)$/i;
  const playerIdOf = (a) => a.dataset?.ysPlayerid || (a.getAttribute("href")?.match(/\/players\/(\d+)(?:[/?#]|$)/) || [])[1] || null;

  /** The link with the player's name: an id (data attribute or ".../players/<id>" address) and a
   *  name as text. Old seasons' pages put the id attribute only on a "Video Forecast" link. */
  function playerLink(scope) {
    const links = [...scope.querySelectorAll("a[data-ys-playerid], a[href*='/players/']")]
      .filter((a) => playerIdOf(a) && clean(a.innerText) && !NOT_A_NAME.test(clean(a.innerText)));
    return links.find((a) => a.classList.contains("name")) || links[0] || null;
  }

  // "UTA - PG,SG"
  const TEAM_POS = /^([A-Za-z]{2,4}) - ((?:PG|SG|G|SF|PF|F|C|Util|UTIL|IL|NA)(?:, ?(?:PG|SG|G|SF|PF|F|C|Util|UTIL|IL|NA))*)$/;
  function teamPosIn(scope) {
    // the injury tag also uses .Fz-xxs, so match the "TEAM - POS" form
    const quick = [...scope.querySelectorAll(".Fz-xxs")].map((e) => clean(e.innerText)).find((t) => TEAM_POS.test(t));
    if (quick) return quick;
    return [...scope.querySelectorAll("span, div, em, small, p")].map((e) => clean(e.innerText)).find((t) => TEAM_POS.test(t)) || "";
  }

  // the player's picture: a Yahoo CDN image whose address looks like a headshot (lazy-loaded ones
  // keep it in data-src); in his cell first, else in the row
  const PHOTO_HOST = /^https:\/\/(s\.yimg\.com|yahoofantasysports-res\.cloudinary\.com)\//;
  const HEADSHOT = /headshot|players_l|nba_cutout|\/players?\//i;
  const imgSrc = (img) => img.getAttribute("data-src") || img.getAttribute("src") || "";
  function photoIn(cell, row) {
    const ok = (src) => PHOTO_HOST.test(src) && !/\.svg(\?|$)/i.test(src) && HEADSHOT.test(src);
    return [...cell.querySelectorAll("img")].map(imgSrc).find(ok) || (row ? [...row.querySelectorAll("img")].map(imgSrc).find(ok) : "") || "";
  }

  /** A player from his table cell; `row` is searched too when the cell lacks the name or team. */
  function parsePlayerCell(cell, row) {
    const a = playerLink(cell) || (row && playerLink(row));
    if (!a) return null;
    const teamPos = teamPosIn(cell) || (row ? teamPosIn(row) : "");
    const [nba_team, pos] = teamPos.split(" - ");
    const image = photoIn(cell, row);
    return {
      ...(image ? { image } : {}),
      id: playerIdOf(a),
      name: clean(a.innerText),
      nba_team: clean(nba_team),
      positions: (pos || "").split(",").map(clean).filter(Boolean),
      status: clean(cell.querySelector(".F-injury")?.innerText),
    };
  }

  /** Parse a roster-style stats table -> [{player, slot, line}] */
  function parseRosterTable(doc) {
    const out = [];
    for (const table of doc.querySelectorAll("table")) {
      const h = headerMap(table);
      if (!h || h.map.player == null) continue;
      let after = false;
      for (const row of table.rows) {
        if (row === h.row) { after = true; continue; }
        if (!after) continue;
        const pc = cellAt(row, h.map.player);
        const player = pc && parsePlayerCell(pc, row);
        if (!player) continue;
        const slot = row.querySelector("[data-pos]")?.dataset.pos || clean(cellAt(row, h.map.pos ?? 0)?.innerText) || "BN";
        const line = {};
        let any = false;
        for (const [col, idx] of Object.entries(h.map)) {
          if (!(col in STAT_COLS) || idx == null) continue;
          const txt = clean(cellAt(row, idx)?.innerText);
          const target = STAT_COLS[col];
          if (Array.isArray(target)) {
            const [m, a] = txt.split("/");
            const vm = num(m), va = num(a);
            if (vm != null && va != null) { line[target[0]] = vm; line[target[1]] = va; any = true; }
          } else {
            const v = num(txt);
            if (v != null) { line[target] = v; if (target !== "GP") any = true; }
          }
        }
        out.push({ player, slot: slot === "Util" ? "UTIL" : slot, line: any ? line : null });
      }
    }
    return out;
  }

  // ------------------------------------------------------------ pages
  async function settings(base) {
    const doc = await get(`${base}/settings`);
    const kv = {};
    doc.querySelectorAll("table tr").forEach((tr) => {
      if (tr.cells.length >= 2) kv[clean(tr.cells[0].innerText).replace(/:$/, "")] = clean(tr.cells[1].innerText);
    });
    const cats = [...(kv["Players Stat Categories"] || "").matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
    // e.g. "Playoffs: Week 21, 22 and 23 (6 teams)" -> [21, 22, 23]
    // only the numbers after "Week": "6 teams, Week 21, 22 and 23" must not read as week 6
    const po = Object.entries(kv).find(([k, v]) => /playoff/i.test(k) && /Weeks?\s+\d+/i.test(v));
    const tail = po ? po[1].slice(po[1].search(/Weeks?\s+\d/i)).split(/[(;]|teams?/i)[0] : "";
    const playoff_weeks = [...tail.matchAll(/\d+/g)].map((m) => +m[0]).filter((w) => w > 0 && w < 40);
    // "(6 teams)": how many teams make the playoffs
    const nTeams = po ? +(po[1].match(/(\d+)\s*teams?/i) || [])[1] : NaN;
    return {
      name: kv["League Name"],
      scoring_type: kv["Scoring Type"],
      roster_positions: (kv["Roster Positions"] || "").split(",").map(clean),
      categories: cats,
      playoff_weeks,
      ...(nTeams > 1 ? { playoff_teams: nTeams } : {}),
    };
  }

  async function teams(base) {
    const doc = await get(`${base}/teams`);
    const re = teamLink(base);
    const seen = {}, logos = {};
    let my = null;
    doc.querySelectorAll("a").forEach((a) => {
      const m = (a.getAttribute("href") || "").match(re);
      if (!m) return;
      const img = a.querySelector("img");
      if (img?.getAttribute("src")) logos[m[1]] = logos[m[1]] || img.getAttribute("src");   // team picture (URL only)
      const t = clean(a.innerText);
      if (!t) return;
      if (t === "My Team") { my = m[1]; return; }
      seen[m[1]] = seen[m[1]] || t;
    });
    const managers = teamManagers(doc, re);
    return { teams: Object.entries(seen).map(([id, name]) => ({ id, name, logo: logos[id] || null, ...(managers[id] ? { manager: managers[id] } : {}) })), my_team: my };
  }

  /** team id -> manager nickname, from a "Manager" column (or a profile link in the team's row).
   *  Used to follow the same person across seasons; empty if the page has neither. */
  function teamManagers(doc, re) {
    const out = {};
    const tidOf = (row) => {
      for (const a of row.querySelectorAll("a")) {
        const m = (a.getAttribute("href") || "").match(re);
        if (m && clean(a.innerText)) return m[1];
      }
      return null;
    };
    // "Osman SerhatCommissioner": the commissioner badge is glued to the name
    const strip = (s) => clean(s).replace(/\s*\((you|sen)\)\s*$/i, "").replace(/\s*(co-?)?commissioner\s*$/i, "").trim();
    for (const table of doc.querySelectorAll("table")) {
      const hdr = [...table.rows].find((r) => [...r.cells].some((c) => /^Managers?$/i.test(clean(c.innerText))));
      let col = -1, x = 0;
      if (hdr) for (const c of hdr.cells) { if (/^Managers?$/i.test(clean(c.innerText))) col = x; x += c.colSpan || 1; }
      for (const row of table.rows) {
        if (row === hdr) continue;
        const tid = tidOf(row);
        if (!tid || out[tid]) continue;
        let name = col >= 0 ? strip(cellAt(row, col)?.innerText) : "";
        if (!name) name = strip([...row.querySelectorAll('a[href*="profile"]')].map((a) => a.innerText).find((t) => clean(t)));
        if (name) out[tid] = name;
      }
    }
    return out;
  }

  async function weekInfo(base, week, myTeam) {
    const home = await get(`${base}?matchup_week=${week}&module=matchups&lhst=matchups`);
    const pairs = dedupePairs([...new Set([...home.querySelectorAll('a[href*="matchup?week="]')].map((a) => a.getAttribute("href")))]
      .map((h) => new URL(h, location.origin))
      .filter((u) => u.searchParams.get("week") == week)
      .map((u) => [u.searchParams.get("mid1"), u.searchParams.get("mid2")])
      .filter(([a, b]) => a && b));
    // the week's days are read from one matchup page: my team's if it plays, else any team that does
    const ref = pairs.some((p) => p.includes(myTeam)) ? myTeam : pairs[0]?.[0] ?? myTeam;
    if (!ref) return { week, pairs, dates: [] };
    const m = await get(`${base}/matchup?week=${week}&mid1=${ref}`);
    const dates = [...new Set([...m.querySelectorAll("a, option")]
      .map((a) => a.getAttribute("href") || a.value || "")
      .map((h) => (h.match(/[?&]week=(\d+)&date=(\d{4}-\d{2}-\d{2})/) || []))
      .filter((x) => x[1] == week).map((x) => x[2]))].sort();
    return { week, pairs, dates };
  }
  function dedupePairs(pairs) {
    const seen = new Set();
    return pairs.filter(([a, b]) => { const k = [a, b].sort().join("-"); if (seen.has(k)) return false; seen.add(k); return true; });
  }

  async function officialTotals(base, week, a, b) {
    const doc = await get(`${base}/matchup?week=${week}&mid1=${a}&mid2=${b}`);
    for (const table of doc.querySelectorAll("table")) {
      const hdr = table.rows[0];
      if (!hdr || clean(hdr.cells[0]?.innerText) !== "Team") continue;
      const cols = [...hdr.cells].map((c) => clean(c.innerText).replace(/\*$/, ""));
      const rows = [...table.rows].slice(1, 3).map((r) => {
        const line = {};
        cols.forEach((c, i) => {
          const t = clean(r.cells[i]?.innerText);
          if (Array.isArray(STAT_COLS[c])) { const [x, y] = t.split("/"); line[STAT_COLS[c][0]] = num(x); line[STAT_COLS[c][1]] = num(y); }
          else if (STAT_COLS[c]) line[STAT_COLS[c]] = num(t);
        });
        return line;
      });
      return { [a]: rows[0], [b]: rows[1] };
    }
    return null;
  }

  // ------------------------------------------------------------ public tasks
  // Each task reads at most a few pages; background.js calls them one by one.

  /** League basics. `yearHint`: the season year when the page address names one (old seasons).
   *  `season` is null when neither the page nor the hint tells the year. */
  async function leagueInfo(base, yearHint) {
    const s = await settings(base);
    const t = await teams(base);
    const home = await get(base);
    const cur = Math.max(1, ...[...home.querySelectorAll('a[href*="matchup?week="]')]
      .map((a) => +(a.getAttribute("href").match(/week=(\d+)/) || [])[1] || 0));
    const seasonView = [...home.querySelectorAll("a, option")]
      .map((a) => (a.getAttribute("href") || a.value || "").match(/stat2=AS_(\d{4})/)).find(Boolean);
    const year = seasonView ? +seasonView[1] : yearHint ? +yearHint : null;
    const now = new Date();
    const season_view = year ? `AS_${year}` : `AS_${now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1}`;
    return { league_id: lidOf(base), ...s, ...t, current_week: cur, season_view, season: year };
  }

  /** One team's roster with per-game averages for a stat view (AS_2026, AL30, AL14, AL7). */
  async function teamAverages(base, tid, view) {
    const doc = await get(`${base}/${tid}?stat1=AS&stat2=${view}`);
    return parseRosterTable(doc).map((r) => ({ player: r.player, line: r.line }));
  }

  async function weekMeta(base, w, myTeam) {
    return weekInfo(base, w, myTeam);
  }

  async function matchupTotals(base, w, a, b) {
    return (await officialTotals(base, w, a, b)) || {};
  }

  /** One team's lineup + box scores for one date. */
  async function teamDay(base, d, tid) {
    const doc = await get(`${base}/${tid}?date=${d}`);
    return parseRosterTable(doc).map((r) => ({
      player: r.player,
      slot: r.slot,
      // 0 minutes = did not play
      line: r.line && r.line.MIN === 0 ? null : r.line,
    }));
  }

  /** Draft results: [{round, pick, overall, player, team_name}] */
  async function draft(base) {
    const doc = await get(`${base}/draftresults`);
    const picks = [];
    for (const table of doc.querySelectorAll("table")) {
      const m = clean(table.rows[0]?.innerText).match(/^Round (\d+)/);
      if (!m) continue;
      for (const row of [...table.rows].slice(1)) {
        const a = playerLink(row);
        const id = a && playerIdOf(a);
        if (!id) continue;
        const tp = clean(row.cells[1]?.querySelector("span")?.innerText).replace(/^\(|\)$/g, "");
        const [nba_team, pos] = tp.split(" - ");
        picks.push({
          round: +m[1], pick: parseInt(clean(row.cells[0].innerText), 10),
          player: { id, name: clean(a.innerText), nba_team: clean(nba_team), positions: (pos || "").split(",").map(clean).filter(Boolean) },
          team_name: clean(row.cells[2]?.getAttribute("title") || row.cells[2]?.innerText),
        });
      }
    }
    const perRound = Math.max(0, ...picks.map((p) => p.pick));
    picks.forEach((p) => { p.overall = (p.round - 1) * perRound + p.pick; });
    return picks;
  }

  /** One page (25 rows) of the transaction log, newest first.
   *  -> {rows: [{ts, team, moves: [{player, action: add|drop|trade, source}]}], more} */
  async function transactions(base, offset) {
    const doc = await get(`${base}/transactions?transactionsfilter=all&count=${offset}`);
    const re = new RegExp(`/${lidOf(base)}/\\d+$`);
    const table = doc.querySelector("table.Tst-transaction-table") ||
      [...doc.querySelectorAll("table")].find((t) => t.querySelector('a[href*="/players/"]'));
    const rows = [];
    for (const tr of table ? table.rows : []) {
      const text = clean(tr.innerText);
      // "Nov 17, 3:47 am"; old seasons may print the year instead of the time ("Nov 17, 2025")
      const ts = (text.match(/[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [ap]m/) || text.match(/[A-Z][a-z]{2} \d{1,2}, 20\d{2}/) || [])[0];
      const teamHref = [...tr.querySelectorAll("a")].map((a) => a.getAttribute("href") || "").find((h) => re.test(h));
      if (!ts || !teamHref) continue;
      const isTrade = /Traded to/.test(text);
      const moves = [];
      const seen = new Set();
      for (const a of tr.querySelectorAll('a[href*="/players/"]')) {
        const id = (a.getAttribute("href").match(/\/players\/(\d+)$/) || [])[1];
        if (!id) continue;                                   // skips the ".../news" note links
        if (seen.has(id) || !clean(a.innerText) || NOT_A_NAME.test(clean(a.innerText))) continue;   // "Video Forecast" etc.
        seen.add(id);
        const box = a.closest("div, p") || a.parentElement;
        const src = clean(box.querySelector("h6")?.innerText);
        const tp = clean(box.querySelector("span")?.innerText);
        const [nba_team, pos] = tp.split(" - ");
        moves.push({
          player: { id, name: clean(a.innerText), nba_team: clean(nba_team), positions: (pos || "").split(",").map(clean).filter(Boolean) },
          action: isTrade ? "trade" : /^To /.test(src) ? "drop" : "add",
          source: src,
        });
      }
      if (moves.length) rows.push({ ts, team: teamHref.split("/").pop(), moves });
    }
    return { rows, more: !!table && table.rows.length >= 25 };
  }

  /** One page (25 players) of the league-wide player list, best current rank first,
   *  with season per-game averages. Used to value free agents and dropped draft picks. */
  async function playerPool(base, view, offset) {
    const doc = await get(`${base}/players?status=ALL&pos=P&cut_type=33&stat1=S_${view}&myteam=0&sort=AR&sdir=1&count=${offset}`);
    return parseRosterTable(doc).map((r) => ({ player: r.player, line: r.line }));
  }

  /** One team's "Opponents" view: the next 14 days of NBA games for every roster player,
   *  plus today's lineup slot. -> {dates: ["11/16", ...], rows: [{player, slot, games: [bool]}]} */
  async function teamSchedule(base, tid) {
    const doc = await get(`${base}/${tid}?stat1=O`);
    for (const table of doc.querySelectorAll("table")) {
      const h = headerMap(table);
      if (!h || h.map.player == null) continue;
      const cols = [];
      let col = 0;
      for (const c of h.row.cells) {
        const t = clean(c.innerText);
        if (/^\d{1,2}\/\d{1,2}$/.test(t)) cols.push({ date: t, col });
        col += c.colSpan || 1;
      }
      if (!cols.length) continue;
      const rows = [];
      let after = false;
      for (const row of table.rows) {
        if (row === h.row) { after = true; continue; }
        if (!after) continue;
        const pc = cellAt(row, h.map.player);
        const player = pc && parsePlayerCell(pc, row);
        if (!player) continue;
        const slot = row.querySelector("[data-pos]")?.dataset.pos || clean(cellAt(row, h.map.pos ?? 0)?.innerText) || "BN";
        rows.push({ player, slot: slot === "Util" ? "UTIL" : slot,
                    games: cols.map((c) => clean(cellAt(row, c.col)?.innerText) !== "") });
      }
      return { dates: cols.map((c) => c.date), rows };
    }
    return { dates: [], rows: [] };
  }

  /** Yahoo's standings page: [{team, rank, record?}] in the order Yahoo lists them.
   *  For a finished season this is the final table as Yahoo shows it. */
  async function standings(base) {
    const doc = await get(`${base}/standings`);
    const re = teamLink(base);
    for (const table of doc.querySelectorAll("table")) {
      const rows = [];
      for (const tr of table.rows) {
        const a = [...tr.querySelectorAll("a")].find((x) => re.test(x.getAttribute("href") || "") && clean(x.innerText));
        if (!a) continue;
        const team = a.getAttribute("href").match(re)[1];
        const rank = parseInt(clean(tr.cells[0]?.innerText), 10);
        if (!Number.isFinite(rank) || rows.some((r) => r.team === team)) continue;
        const rec = clean(tr.innerText).match(/\b(\d+)-(\d+)-(\d+)\b/);
        rows.push({ team, rank, ...(rec ? { record: [+rec[1], +rec[2], +rec[3]] } : {}) });
      }
      if (rows.length >= 2) return rows;
    }
    return [];
  }

  /** Player photos of one NBA team (Yahoo team id 1..30), from the JSON Yahoo's own player card
   *  asks for: its depth chart lists every player as {playerId: "nba.p.<id>", suggestedHeadshot: {url}}.
   *  -> {"<id>": url}; {} when Yahoo answers with something else (photos are only a nicety). */
  async function teamHeadshots(nbaTeam) {
    const url = `https://graphite.sports.yahoo.com/v1/query/fantasyFE/playerNotesTeamDetails?teamId=nba.t.${nbaTeam}&logoWidth=100&logoHeight=100&rangeStartDate=current&count=1`;
    const r = await fetch(url, { credentials: "include", signal: AbortSignal.timeout(20000) });
    if (r.status === 999 || r.status === 429) throw new Error("RATE_LIMIT");
    if (!r.ok) return {};
    const out = {};
    const walk = (x) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!x || typeof x !== "object") return;
      const id = typeof x.playerId === "string" && (x.playerId.match(/^nba\.p\.(\d+)$/) || [])[1];
      const src = x.suggestedHeadshot?.url || x.headshot?.url;
      if (id && typeof src === "string") out[id] = src;
      Object.values(x).forEach(walk);
    };
    walk(await r.json().catch(() => null));
    return out;
  }

  /** A page's HTML, kept by the app when a page could not be understood (data/debug/). */
  async function rawPage(path) {
    const doc = await get(path);
    return "<!doctype html>\n" + doc.documentElement.outerHTML;
  }

  window.__takas = { rawPage, leagueInfo, teamAverages, weekMeta, matchupTotals, teamDay, draft, transactions, playerPool, teamSchedule, standings, teamHeadshots, parseRosterTable, get };
})();
