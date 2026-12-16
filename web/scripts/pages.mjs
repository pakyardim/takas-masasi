// One HTML file per page (dist/trade.html, dist/draft.html ...), so a shared link shows that
// page's title, description and picture (WhatsApp, X, Telegram ... read only the HTML; they run
// no JavaScript). Every file is the same app; only the <head> differs. Run by `npm run build:site`
// after copy-data.mjs.
//
//   SITE_URL=https://example.vercel.app   absolute address for og:image / og:url (link previews
//                                          need it); without it the picture tags are left out
//   VITE_WRAPPED=1                         the flagged "Paketlenmiş" page is built too
//
// Also writes dist/og/pages.json (read and removed by scripts/og.py, which draws the pictures)
// and, with --vercel <file>, the Vercel Build Output config that serves /trade from trade.html.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const dist = new URL("../dist/", import.meta.url);
const site = (process.env.SITE_URL || "").replace(/\/+$/, "");
const vercelOut = process.argv.includes("--vercel") ? process.argv[process.argv.indexOf("--vercel") + 1] : null;

const all = JSON.parse(readFileSync(new URL("../src/pages.json", import.meta.url), "utf8"));
const home = all.find((p) => p.id === "home");          // the home page is index.html ("/")
const pages = all.filter((p) => p.id !== "home");
if (process.env.VITE_WRAPPED === "1") {
  const year = readFileSync(new URL("../src/flags.ts", import.meta.url), "utf8").match(/WRAPPED_YEAR = (\d+)/)?.[1];
  pages.unshift({ id: "wrapped", label: `${year} Paketlenmiş`, desc: `Takımının ${year} yılı, hikâye hikâye.` });
}
const leagueFile = new URL("data/league.json", dist);
const league = existsSync(leagueFile) ? JSON.parse(readFileSync(leagueFile, "utf8")).base?.name ?? "" : "";
const version = new Date().toISOString().slice(0, 10).replaceAll("-", "");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const template = readFileSync(new URL("index.html", dist), "utf8");

function head({ id, label, desc }) {
  const title = label ? `${label} · Takas Masası` : "Takas Masası";
  const description = desc ?? `${league ? league + ": " : ""}takas analizi, puan durumu, playoff, draft ve transferler. Saf istatistik.`;
  const url = site ? `${site}/${id ?? ""}` : "";
  const image = site ? `${site}/og/${id ?? "home"}.png?v=${version}` : "";
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Takas Masası">`,
    `<meta property="og:locale" content="tr_TR">`,
    `<meta property="og:title" content="${esc(league && label ? `${label} · ${league}` : title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    url && `<meta property="og:url" content="${esc(url)}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    image && `<meta property="og:image:width" content="1200">`,
    image && `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
  ].filter(Boolean).join("\n  ");
}

const withHead = (page) => template.replace(/<title>[^<]*<\/title>/, head(page));
writeFileSync(new URL("index.html", dist), withHead({ desc: home?.desc }));
for (const p of pages) writeFileSync(new URL(`${p.id}.html`, dist), withHead(p));

mkdirSync(new URL("og/", dist), { recursive: true });
writeFileSync(new URL("og/pages.json", dist), JSON.stringify({ league, pages: [{ id: "home", label: "", desc: home?.desc ?? "" }, ...pages] }));

if (vercelOut) {
  // /trade and /trade/ -> trade.html; files (assets, data, og) as they are; anything else -> the app
  const ids = pages.map((p) => p.id).join("|");
  writeFileSync(vercelOut, JSON.stringify({
    version: 3,
    routes: [
      { handle: "filesystem" },
      { src: `^/(${ids})/?$`, dest: "/$1.html" },
      { src: "^/.*$", dest: "/index.html" },
    ],
  }, null, 2));
}
console.log(`pages: ${pages.length} pages + index${site ? ` (previews for ${site})` : " (no SITE_URL: no preview pictures)"}`);
