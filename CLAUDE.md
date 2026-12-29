# Takas Masası: proje kuralları

Yahoo Fantasy NBA ligi için istatistik sitesi. Arayüz Türkçe. Ayrıntılar `README.md` dosyasında.

## Yeni sayfa kuralı (zorunlu)

Her yeni sayfa ve her yeni kart ya da tablo bölümü, **görsel çıkarma seçeneği** içermek zorunda.

1. Sayfa başlığını `PageHead` ile yaz ve düğmeyi çocuğu olarak ekle:
   ```tsx
   <PageHead title="..." sub="...">
     {r?.available && <PosterButton name="sayfa-adi" make={() => xPoster(r)} />}
   </PageHead>
   ```
2. `web/src/posters.ts` içine `xPoster(...)` fonksiyonunu ekle. Görsel, `drawPoster` ile çizilir; içinde sayfanın asıl sayıları olmalı, sadece başlık değil. Bkz. `injuriesPoster`, `powerPoster`.
3. Görsel, sayfa verisi yüklenmeden önce ya da veri yokken çalışmamalı; düğme yalnızca veri varken görünür.
4. Bir kart ya da bölüm sayfada çok küçük bir ayrıntıysa, o bölümü kapsayan sayfanın görseline ekle. Yeni bir sayfa oluştururken görsel yoksa bunu kullanıcıya açıkça söyle.

Mevcut görseller: lig özeti (Ana Sayfa), takas (Takas Analizi), herkese karşı (Ya Olsaydı?), senaryo (Ya Olsaydı?), fikstür şansı, hamle etkisi (sezon tabloları ve seçili haftanın skorları), güç sıralaması, puan durumu, playoff (eşleşme ağacı, sıralama maçları, son sıralama, seçili maçın kategorileri; playoff başlamadıysa playoff yarışı), playoff geçmişi (Playoff'taki kart), kategori liderleri (oyuncular ve menajerler, iki ayrı görsel), draft, transfer, sakatlıklar, oyuncu ve takım profili (isme tıklayınca açılan pencere), kim kimi yenerdi (puan durumu görselinin içinde), tüm sezonlar (Puan Durumu'ndaki kart), 2026 Paketlenmiş (özet görseli, içinde "Ligin ödülleri" tablosuyla, ve son hikâyedeki 1080×1920 hikâye görseli).

Yeni sayfa: `web/src/pages.json` dosyasına ekle (adres, menüdeki ad, bağlantı önizlemesi açıklaması), bileşeni `app.tsx` içindeki `VIEWS` listesine koy ve menü ikonunu `web/src/icons.tsx` içine ekle (menü sayfaları ikonla gösterir). Adres, sayfa başına HTML, önizleme görseli ve Vercel yönlendirmesi bu listeden üretilir. Bayraklı bir sayfa `pages.json` dosyasına girmez (metni bayrak kapalıyken derlemeye girerdi); `app.tsx` ve `web/scripts/pages.mjs` içinde bayrakla eklenir.

Bayraklı özellikler (`web/src/flags.ts`, ör. 2026 Paketlenmiş): bayrak kapalıyken kodu derlenmiş siteye girmemeli. Sekme `app.tsx` içinde bayrağın içindeki dinamik `import()` ile yüklenir; değişiklikten sonra bayraksız derleyip `web/dist` içinde sekmenin metinlerini ara.

Eski sezonlar: üstteki sezon seçici bütün sayfaları seçilen sezona çevirir (`store.season.archived`). Yeni bir sayfa eski sezonda da çalışmalı ya da o sezonda gizlenmeli (Güç Sıralaması gibi).

## Veri ve gizlilik

- `data/` klasörü repoda değil (`.gitignore`). Lig verisi yalnızca `scripts/publish.sh` ile yayınlanır.
- Yayınlanan sitede menajer adları ve logolar vardır; test verisi eklerken gerçek veri kullanma, küçük uydurma lig kullan (`web/tests/fixtures/`).

## Ürün ilkeleri

- Uygulama yalnızca istatistik gösterir. Yapay zekâ yorumu, tahmin, kazanma olasılığı ya da "şunu al" tipi öneri eklenmez. Sebebi: tahmin rakibe karşı hamle planlamayı kolaylaştırır.
- Hesaplama tarayıcıda yapılır (`web/src/engine/`). Sunucu yoktur.
- 2026 Paketlenmiş'in dili sataşmalıdır: arkadaş arasında oynanan bir oyun, hikâyeler de öyle konuşur (mizah, kudurtma; Twitter ağzı: "king", "kingo", "yarma king" gibi tepkiler; anlatıcı "ben" yerine "bizziko" der). Yeni bir hikâye satırı `web/src/wrapped/banter.ts` içine yazılır, rapordaki bir sayıya bağlı olur ve yine tahmin ya da öneri içermez. Diğer sayfalar düz ve nötr kalır.

## Kontroller (commit öncesi)

```bash
cd web && npx tsc --noEmit && npx vitest run && npm run build
cd .. && .venv/bin/python -m pytest -q tests
```

## Kod

- Türkçe arayüz metinleri; kod adları ve yorumlar Türkçe ya da İngilizce olabilir, tutarlı olsun.
- Her commit mesajında Co-Authored-By satırı olsun (Claude Code'un önerdiği biçimde).
