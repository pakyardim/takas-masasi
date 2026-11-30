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

echo "Site derleniyor…"
(cd web && npm run --silent build:site)

# Vercel Build Output API: static/ klasörü olduğu gibi yayınlanır, projedeki derleme ayarları devreye girmez
rm -rf .vercel/output
mkdir -p .vercel/output
cp -R web/dist .vercel/output/static
echo '{"version":3}' > .vercel/output/config.json

echo "Vercel'e yükleniyor…"
$VERCEL deploy --prebuilt --prod
