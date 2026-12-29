#!/usr/bin/env bash
# Yayınla: siteyi derler, son senkronize edilen lig verisini içine koyar ve
# Vercel'e hazır (prebuilt) olarak yükler. Vercel hiçbir şey derlemez; lig verisi repoya girmez.
#
# İlk çalıştırmada Vercel CLI giriş ister ve bu klasörü bir Vercel projesine bağlar
# (`vercel link`). Bağlantı .vercel/project.json dosyasında saklanır (repoya girmez).
set -euo pipefail
cd "$(dirname "$0")/.."
VERCEL="npx --yes vercel"

[ -f data/league.json ] || { echo "data/league.json yok. Önce eklentiyle senkronize et."; exit 1; }

if [ ! -f .vercel/project.json ]; then
  echo "Bu klasör henüz bir Vercel projesine bağlı değil. Mevcut projeni seç ya da yeni bir proje oluştur."
  $VERCEL link
fi

# Sitenin adresi: bağlantı önizlemelerindeki görsel tam adres ister. Bir kez sorulur, .vercel/site-url
# dosyasında saklanır (repoya girmez). Değiştirmek için: SITE_URL=https://... scripts/publish.sh
if [ -z "${SITE_URL:-}" ] && [ -f .vercel/site-url ]; then SITE_URL="$(cat .vercel/site-url)"; fi
if [ -z "${SITE_URL:-}" ]; then
  DEFAULT_URL="https://$(sed -n 's/.*"projectName":"\([^"]*\)".*/\1/p' .vercel/project.json).vercel.app"
  read -r -p "Sitenin adresi [$DEFAULT_URL]: " SITE_URL
  SITE_URL="${SITE_URL:-$DEFAULT_URL}"
fi
SITE_URL="${SITE_URL%/}"
echo "$SITE_URL" > .vercel/site-url
export SITE_URL

# Hafta içinde bırakılan oyuncuların eksik kutu skorları ("Hamle Etkisi" sayfası için). Senkron sırasında
# zaten okunur; burada yalnızca eksik kalan tamamlanır. Okunamazsa yayın durmaz, sayfa eksiği kendisi yazar.
.venv/bin/python -m backend.gamelogs || echo "Uyarı: bazı maç kayıtları okunamadı; Hamle Etkisi sayfası eksik günleri gösterecek."

echo "Site derleniyor…"
rm -rf .vercel/output
mkdir -p .vercel/output
(cd web && npm run --silent build && node scripts/copy-data.mjs && node scripts/pages.mjs --vercel ../.vercel/output/config.json)
.venv/bin/python scripts/og.py web/dist

# Vercel Build Output API: static/ klasörü olduğu gibi yayınlanır, projedeki derleme ayarları devreye girmez.
# config.json (pages.mjs yazar): /trade gibi adresler kendi HTML dosyasına, bilinmeyenler uygulamaya gider.
cp -R web/dist .vercel/output/static

echo "Vercel'e yükleniyor…"
$VERCEL deploy --prebuilt --prod
