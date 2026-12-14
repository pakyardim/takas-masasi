// Copies the synced league data (../data/league.json, ../data/logos, ../data/history) into dist/data,
// so the built site is complete on its own. Run by `npm run build:site`.
import { cpSync, existsSync, mkdirSync, statSync } from "node:fs";

const src = new URL("../../data/", import.meta.url), dst = new URL("../dist/data/", import.meta.url);
if (!existsSync(new URL("league.json", src))) {
  console.error("data/league.json bulunamadı. Önce eklentiyle senkronize et (ve yayınlamak için veriyi repoya ekle).");
  process.exit(1);
}
mkdirSync(dst, { recursive: true });
cpSync(new URL("league.json", src), new URL("league.json", dst));
if (existsSync(new URL("logos/", src))) cpSync(new URL("logos/", src), new URL("logos/", dst), { recursive: true });
// players' pictures, shared by every season (downloaded by the sync)
if (existsSync(new URL("players/", src))) cpSync(new URL("players/", src), new URL("players/", dst), { recursive: true, filter: (f) => !f.endsWith(".tmp") });
// old seasons (read once with the extension's "Geçmiş sezonu oku"); the site loads them on demand
if (existsSync(new URL("history/", src))) {
  cpSync(new URL("history/", src), new URL("history/", dst), { recursive: true, filter: (f) => !f.endsWith(".tmp") });
}
console.log(`data -> dist/data (${Math.round(statSync(new URL("league.json", dst)).size / 1024)} KB)`);
