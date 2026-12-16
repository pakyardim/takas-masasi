# Takas Masası

Yahoo Fantasy NBA ligin için istatistik araçları. AI yorumu yok, yalnızca hesap.

Uygulama **statik bir site**: lig verisini tek bir dosyadan (`data/league.json`) okur ve bütün hesaplamaları tarayıcıda yapar. Sunucu gerekmez.

## Sekmeler

**Ana Sayfa** (`/`, sitenin açılış sayfası; üstteki takasmasası logosu da buraya döner): Ligin şu anki durumu. Üstte seçili takımın sırası, güç sıralaması ve bu haftaki skoru; altında haftanın bütün eşleşmeleri (hafta bittiyse Yahoo'nun resmi skorları, sürüyorsa anlık skor), puan durumu ve playoff tablosu (playoff başlamadıysa playoff hattı, bittiyse ilk üç). En altta her sayfa için bir kart: sayfanın ne yaptığı ve öne çıkan bir iki sayısı (son takas, en şanslı takım, fikstürden en çok kazanan, güç sıralamasının ilk üçü, kategori lideri, sakatlıktan en çok kaybeden, draftın kelepiri, en iyi ekleme). Karta tıklayınca o sayfa açılır. Görseli ("lig özeti") haftanın eşleşmelerini, puan durumunu ve sayfalardan öne çıkanları içerir. Eski sezonda sezon sonu özeti olur (haftanın eşleşmeleri ve güç sıralaması olmadan).

1. **Takas Analizi:** İki takımdan oyuncu seçersin, paketler kategori kategori karşılaştırılır.
   - maç başı ortalamalar (sezon / son 30 / 14 / 7 gün), oyuncu başına z-skor
   - her iki takımın kategori bazında lig sırasının takastan önceki ve sonraki hali
   - **kadro dengesi:** oyuncu sayısı eşit olmayan takasta bırakılması gereken oyuncular ve açılan yerlere eklenebilecek serbest oyuncular önerilir; seçimleri değiştirebilirsin
2. **Ya Olsaydı?:** Geçmiş bir haftayı yeniden oynatır.
   - **Başka rakip:** o haftaki istatistiklerinle ligdeki her takıma karşı skorun
   - **Günlük diziliş:** bir oyuncuyu tek bir gün için oynat ya da oynatma
   - **Oyuncu değiştir:** çıkan oyuncunun aktif olduğu günlerde yerine gelenin o günkü istatistiği sayılır
3. **Fikstür Şansı:** Haftalık istatistikler aynı kalsa, yalnızca rakipler değişseydi.
   - **Fikstür başka türlü olsaydı:** her takımın gerçek sırası, binlerce başka fikstürdeki ortalama sırası ve olağan aralığı; fikstürün kazandırdığı ya da kaybettirdiği kategori
   - **Kaçıncıyla oynadı:** her hafta rakibin sırası (güncel, o hafta sonundaki ya da o haftaki performans sırası), kaçıncıyla kaç kez oynandığı ve rakiplerin zorluğu
   - **Fikstür değişimi:** iki takım fikstürlerini değiştirseydi her birinin sırası ve rekoru
4. **Güç Sıralaması:** %45 "herkese karşı" kategori oranı, %25 son 2 haftanın formu, %30 bugünkü kadro gücü; fikstür şansı ve haftalık değişim.
5. **Puan Durumu:** Aynı sezonun dört formatta sıralaması: H2H Kategori (gerçek), H2H Tek Galibiyet, Rotisserie ve Puan ligi.
   - **Kim kimi yenerdi:** her takımın her takıma karşı, her hafta karşılaşsalardı alacağı hafta ve kategori rekoru; ya da tek bir haftanın skoru
   - **Tüm sezonlar:** okunmuş eski sezonlar menajer adına göre yan yana (sıra, toplam rekor, herkese karşı, şans)
6. **Playoff:** Eşleşme ağacı (bay geçenlerle), her playoff maçının kategori kategori skoru, sıralama maçları (3.lük, 5.lik, teselli) ve son sıralama.
   - playoff başlamadan önce: bugünkü sıralamayla playoff hattı ve hatta kategori galibiyeti farkı
   - **Playoff geçmişi:** okunmuş eski sezonların şampiyonları, finalleri ve menajer bazında şampiyonluk, final, playoff rekoru
7. **Kategori Liderleri:** Her kategoride maç başı en iyi 10 oyuncu (sezon ya da son 30/14/7 gün; serbest oyuncular dahil ya da yalnızca kadrolular) ve sezon toplamında o kategoride önde olan ilk 3 fantasy takımı.
   - **Menajerler:** her takımın her kategoride sezon toplamı, takımlar arası sırası ve o kategoride haftalık eşleşmelerdeki rekoru; ortalama sıra, kategori liderleri (2. ile farkla) ve her kategorinin tek haftalık rekoru
8. **Draft:** Her seçimin bugüne kadarki değeri, takımların draft sıralaması.
9. **Transferler:** Serbest oyuncu eklemelerinin ve takasların, oyuncunun yeni takımında ürettiği değere göre sıralaması.
10. **Sakatlıklar:** Takım ve oyuncu bazında IL günleri, kaçırılan maçlar ve kaybedilen değer.

**2026 Paketlenmiş** (yıl sonu sekmesi; Aralık sonuna kadar yalnızca geliştirmede görünür, bkz. [Yayına alma](#yayına-alma-vercel)): Seçili takımın 2026 yılı, tam ekran hikâyeler halinde. Hikâyeler sırayla yılın karnesi, büyük sayılar, en çok güvendiğin oyuncu, MVP, ligin MVP'leri, yılın beşlisi, yılın performansı, yedek kulübesi, yılın transferi (en hareketli gün ve hafta günü dahil), yılın takası, kategori kimliği, en fark attığın maç, kalbini kıran hafta, baş belan ve favori rakibin, sezon sonuçları ve fikstür şansı. Oyuncu gösteren hikâyeler aynı ölçüde ligdeki sırayı ve öndeki takımla farkı da verir: "ligin MVP'leri" her takımın MVP'sini seninkiyle farkıyla sıralar; en çok oynayan, beşli, performans, yedek kulübesi ve transfer hikâyelerinde de bir karşılaştırma satırı var. "Yılın takası" takımın yıl içindeki takasları arasından iki tarafın aldığı değer farkının en büyük olduğunu iki taraflı gösterir (değer, Transferler sayfasındaki gibi oyuncunun takastan sonra yeni takımına ürettiği değerdir); takas yapmayan takım ligin aynı ölçüdeki takasını görür. Takasla gelen MVP, en çok oynayan ya da yılın performansının sahibi için hikâyesinde takas tarihi yazar. Karşılaştırmaya yıl içinde eşleşme oynayan bütün takımlar girer; yalnızca bir sezonda oynayan takım o sezonun etiketiyle görünür. Son hikâyede iki görsel düğmesi var: 1080×1920 hikâye görseli ve özet görseli (özet görselinde "Ligle karşılaştırma" ve "Ligin MVP'leri" tabloları da var).
- Yıl, iki sezonun yarısından oluşur: 2025-26'nın ikinci yarısı (playoff dahil) ve 2026-27'nin ilk yarısı. Son günü 2026'da olan bütün bitmiş eşleşmeler sayılır, yani 29 Aralık 2025'te başlayan hafta da dahil. Oyuncu sayıları bu eşleşmelerin günlük kutu skorlarından gelir; transferler takvim yılına göre sayılır.
- Menajer sezondan sezona şu sırayla takip edilir: aynı takım numarası ve menajer; yoksa iki sezonda da bir kez geçen menajer adı; yoksa aynı takım adı.
- Hikâyeler dokunarak ilerler: sağa dokun ileri, sol kenara dokun geri, basılı tutunca durur, aşağı kaydırınca kapanır. Klavyede ok tuşları, boşluk ve Esc kullanılır.

**Eski sezonlar:** Üstteki **Sezon** seçicisinden okunmuş bir eski sezon seçilince bütün sekmeler o sezonu gösterir (Güç Sıralaması hariç; o bugünkü kadroları kullanır). Eski sezonda tablolar playoff hariç normal sezonu kapsar (playoff'lar Playoff sekmesinde), haftalık toplamlar Yahoo'nun resmi rakamlarıdır, Puan Durumu'nda Yahoo'nun kendi sırası da görünür. Takas Analizi sezon sonu kadroları ve sezon ortalamalarıyla çalışır. Seçim adreste durur (`?sezon=2025`), bağlantı paylaşılabilir.

Her sekmede bir **görsel oluştur** düğmesi var: o sayfadaki sonucu paylaşılabilir tek bir görsele çevirir (PNG / JPG / panoya kopyala).

**Adresler ve menü:** Her sayfanın kendi adresi var (`/trade`, `/draft`, `/standings` ...; eski `/#trade` linkleri de çalışır ve yeni adrese çevrilir). Tarayıcının Geri / İleri düğmeleri sayfalar arasında gezer. Paylaşılan bir sayfa linki WhatsApp, X, Telegram gibi uygulamalarda o sayfanın adı, açıklaması ve önizleme görseliyle görünür. Sayfalar bir satıra sığmayınca sığmayanlar **Daha fazla** menüsüne geçer (açık sayfa oradaysa düğme onun adını gösterir); telefonda tek bir düğme açık sayfanın adını gösterir ve bütün sayfaları açıklamalarıyla listeleyen bir panel açar.

Sağ üstteki **Takımım** seçimi, uygulamanın kimi "sen" sayacağını belirler; her ziyaretçi kendi takımını seçer ve seçim o tarayıcıda hatırlanır.

Draft ve Transferler tek bir ölçü kullanır: **değer** = oyuncunun maç başı z-skoru eksi "yedek seviyesi" (en iyi 20 serbest oyuncunun ortalaması), oynadığı maçlarla çarpılır.

## Nasıl çalışıyor

```
Chrome eklentisi ──► yerel senkron uygulaması ──► data/league.json ──► statik site
(Yahoo sayfalarını      (Python, yalnızca senin        (+ data/logos,      (hesap tarayıcıda)
 senin oturumunla okur)  bilgisayarında)                data/history)
```

- **Eklenti** (`extension/`): Yahoo'ya giriş yapmış olduğun Chrome'da lig sayfalarını okur (yalnızca okur) ve veriyi bilgisayarındaki senkron uygulamasına gönderir.
- **Senkron uygulaması** (`backend/`): Gelen veriyi `data/league.json` içinde birleştirir, takım logolarını indirir. Başka bir şey yapmaz.
- **Site** (`web/`): Vite + Preact + TypeScript. Hesaplama motoru `web/src/engine/` altında.

## Kurulum (bir kez)

Python 3.11+ ve Node 20+ gerekir.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cd web && npm install && npm run build && cd ..
```

Eklenti: Chrome'da `chrome://extensions` → **Geliştirici modu** → **Paketlenmemiş öğe yükle** → `extension/` klasörü.

## Veriyi güncelleme

1. Senkron uygulamasını başlat:
   ```bash
   .venv/bin/uvicorn backend.app:app
   ```
2. Chrome'da Yahoo'daki ligini aç, eklenti simgesine tıkla → **Senkronize et**.
3. http://127.0.0.1:8000 adresinde güncel veriyle siteye bakabilirsin.

İlk senkron bütün sezonu okur (6–8 dakika). Sonrakiler yalnızca eksik olanı okur: bitmiş haftalar ve kayıtlı günler atlanır, son 2 gün yeniden okunur, kadrolar ve ortalamalar en fazla 6 saatte bir yenilenir. Yahoo geçici hız sınırı koyarsa (HTTP 999) eklenti birkaç dakika bekleyip kaldığı yerden devam eder.

## Yayına alma (Vercel)

Site statik olduğu için sunucu gerekmez. Yayınlamak tek komut:

```bash
scripts/publish.sh
```

Komut siteyi derler, `data/` klasöründeki lig verisini ve logoları içine koyar ve hazır siteyi Vercel'e yükler (Vercel tarafında derleme yapılmaz). **Lig verisi repoya girmez.** Ayrıca her sayfa için ayrı bir HTML dosyası (`trade.html` ...) ve 1200×630 bağlantı önizleme görseli (`og/trade.png` ...) üretir; Vercel `/trade` adresini `trade.html` dosyasından sunar.

**Sitenin adresi:** Önizleme görselleri tam adres ister. İlk yayında komut sitenin adresini sorar (önerilen: `https://<proje-adı>.vercel.app`) ve `.vercel/site-url` dosyasına kaydeder. Adres değişirse (ör. kendi alan adın) o dosyayı sil ya da `SITE_URL=https://... scripts/publish.sh` ile yayınla. WhatsApp önizlemeleri bir süre önbellekte tutar; görsel adresine tarih eklendiği için yeni yayından sonra yeni paylaşımlar yeni görseli alır.

İlk çalıştırmada:

1. Ücretsiz bir Vercel hesabın olmalı (https://vercel.com/signup).
2. Komut Vercel girişi ister, sonra klasörü bir Vercel projesine bağlar (`vercel link`): mevcut projeni seç ya da yeni oluştur. Bağlantı `.vercel/` klasöründe saklanır (repoya girmez).

Sonraki güncellemeler: eklentiyle senkronize et, sonra `scripts/publish.sh`.

**2026 Paketlenmiş'i açmak (Aralık sonu):** Sekme bir bayrağın arkasında (`web/src/flags.ts`). `npm run dev` ile her zaman görünür. Normal `scripts/publish.sh` yayınında görünmez; kodu derlenmiş siteye hiç girmez. Açmak için:

1. Yılın son eşleşmesi bittikten sonra eklentiyle senkronize et. Son günü 2026'da olan eşleşmeler sayılır; Ocak'ta biten hafta 2027'ye kalır.
2. Şu komutla yayınla: `VITE_WRAPPED=1 scripts/publish.sh`

Sonraki her yayında da `VITE_WRAPPED=1` ver, yoksa sekme kalkar. Bayrağı kalıcı açmak için `web/src/flags.ts` içinde `WRAPPED` değerini `true` yap.

**Önemli:** Vercel projesi GitHub'a bağlıysa her push verisiz bir site yayınlar ve canlı siteyi bozar. Vercel'de proje ayarlarından Git bağlantısını kaldır (Settings → Git → Disconnect) ya da `main` için otomatik yayını kapat.

Kimler görebilir:

- Site, bağlantıyı bilen herkese açıktır. Tahmin edilmesi zor bir proje adı seçip bağlantıyı yalnızca gruba atmak en basit yoldur.
- Giriş kapısı istersen Vercel'in "Deployment Protection" ayarına bakabilirsin (bazı seçenekler ücretli planlarda).

## Sık yapılacaklar (özet)

**Yeni veri çekmek (sync) ve yayınlamak:**

1. Chrome'da eklentinin sürümü 0.13.0 olsun (`chrome://extensions`, ↻ ile yeniden yükle).
2. Proje klasöründe senkron uygulamasını başlat: `.venv/bin/uvicorn backend.app:app` (açık kalmalı).
3. Yahoo lig sayfasını aç, eklentiye tıkla → **Senkronize et**. İlk seferde 6–8 dk, sonra kısa sürer. "Tamam" mesajını bekle.
4. İstersen http://127.0.0.1:8000 adresinden kontrol et.
5. `scripts/publish.sh` ile yayınla (Vercel).

**Sakatlık takibi için (sürüm 0.9.0):**

- Eklentiyi güncelledikten sonra bir kez **"Her şeyi baştan oku (sakatlık durumları ve geçen sezon için)"** kutusunu işaretleyip senkronla. Bu, geçmiş günlerdeki sakatlık durumlarını da okur (yaklaşık 8–10 dk). Bu seferden sonrası normal senkronla yetişir.
- Geçen sezonun oyuncu ortalamaları da bu sırada bir kez çekilir. Sakatlık sayfasında bir oyuncunun bu sezonki maçı 10'dan azsa, kaybettiği değer geçen sezonun ortalamasıyla hesaplanır.

**Oyuncu fotoğrafları (sürüm 0.13.0):** Yahoo'nun sayfalarında oyuncu fotoğrafı yok; fotoğraf yalnızca oyuncuya tıklayınca açılan kartta, Yahoo'nun ayrı bir veri isteğinden geliyor. Eklenti haftada bir, 30 NBA takımının oyuncu listesini bu istekten okur (30 istek) ve fotoğraf adreslerini gönderir. Senkron uygulaması fotoğrafı indirir, 200 piksel yüksekliğe küçültüp WebP yapar (Pillow gerekir: bir kez `.venv/bin/pip install -r requirements.txt`) ve `data/players/` klasörüne koyar. Liste `data/players/index.json` dosyasındadır; bütün sezonlar aynı klasörü kullanır. Bir senkron en fazla 150 yeni fotoğraf indirir, kalanı sonraki senkronlarda gelir; indirilemeyen fotoğraf adresi değişene kadar yeniden denenmez. Artık NBA'de olmayan eski sezon oyuncularının fotoğrafı gelmez. Fotoğraflar oyuncu geçen bütün sayfalarda ve görsellerde görünür; fotoğrafı olmayan oyuncuda yer boş kalmaz. Fotoğraflar NBA'e ve fotoğraf ajanslarına aittir; site herkese açıksa bunu göz önünde bulundur.

**Playoff takım sayısı (sürüm 0.11.2):** Eklenti lig ayarlarındaki "(6 teams)" bilgisini de okur; Playoff sekmesinde playoff hattı bununla çizilir. Eklentiyi güncelleyip bir kez senkronize etmek yeter. Eski sezonlar için gerekmez: playoff'a giren takımlar oynanan maçlardan çıkarılır (istersen **Geçmiş sezonu oku** ile yeniden okuyabilirsin; okunmuş haftalar atlandığı için kısa sürer).

**Geçmiş sezonları okumak (bir kez, sürüm 0.11.1):**

1. Senkron uygulaması açık olsun (`.venv/bin/uvicorn backend.app:app`).
2. Chrome'da Yahoo'da ligin **eski bir sezonunun** sayfasını aç: lig sayfasındaki sezon seçici, lig geçmişi (`/league/<lig-adı>/2025`) ya da o sezonun bir takım sayfası olabilir. Eklenti ligi adresten, adreste yoksa sayfadaki bağlantılardan bulur.
3. Eklentiye tıkla → **Geçmiş sezonu oku**. Bir sezon 30–60 dakika sürer (her normal sezon günü için takım başına bir sayfa). Playoff günleri okunmaz. Durursa ya da Yahoo hız sınırı koyarsa aynı düğmeye tekrar bas, kaldığı yerden devam eder; eksik ya da boş okunmuş kısımlar (kadrolar, günler, oyuncu listesi) da yeniden okunur.
4. Diğer eski sezonlar için 2–3'ü tekrarla. Her sezon `data/history/<lig-id>.json` dosyasına yazılır; `data/history/index.json` listeyi tutar.
5. `scripts/publish.sh` ile yayınla; sezon seçicide eski sezonlar görünür.

Eklenti bir sayfayı anlayamazsa (az oyuncu bulursa) okumayı durdurur ve sayfanın kopyasını `data/debug/` klasörüne kaydeder; bu klasör yayınlanmaz.

Eski sezon sayfasında **Senkronize et** düğmesi kapalıdır: güncel sezonun yerine eski sezon yazılmasın diye. Senkron, kayıtlı ligden farklı bir lig görürse durur. Yeni sezona geçerken (Yahoo yeni sezonda ligi yeni bir ID ile açar) **Her şeyi baştan oku** kutusunu işaretleyip senkronla: kayıtlı sezon silinmez, `data/history/` altına taşınır ve sezon seçicide görünür.

**Kod değiştirdikten sonra:** GitHub'a push etmek siteyi güncellemez. Değişikliğin yayında görünmesi için `scripts/publish.sh` çalıştırılır (veri senkronlanmamış olsa bile aynı komut yeterli). Senkron uygulamasının (`backend/`) kodu değiştiyse açık olan uygulamayı durdurup (Ctrl+C) yeniden başlat; eklenti de `chrome://extensions` sayfasından ↻ ile yenilenir.

**Açık kararlar:**

- Yahoo Product Sans fontu kullanılmıyor (Yahoo'nun tescilli fontu; herkese açık sitede dağıtılması izin gerektirir). Yerine Inter ya da Figtree gibi açık lisanslı bir font konulabilir. Henüz yapılmadı.
- Yahoo'nun sakatlık bayrakları ("O", "Q") artık günlük olarak kaydediliyor; yalnızca "O" ve IL slotundakiler sakat sayılıyor.
- Otomatik yayın (GitHub'a push'ta siteyi kendiliğinden güncelleme) için lig verisinin GitHub dışında bir yerde (ör. bir nesne depolama servisi) tutulması gerekir. Henüz kurulmadı; şimdilik elle yayınlanıyor.

**Mobil:** 375 px genişlikte kontrol edildi; yatay kayma yok. Geniş tablolar kendi kutusu içinde kayar.

## Neden AI yorumu, tavsiye veya tahmin yok?

- **Amaç istatistik karşılaştırmasıydı.** Uygulama "şunu yap" demez; sayıları ve farkları gösterir. Karar kullanıcıya aittir.
- **Tahmin ve öneri, hile riskini artırır.** Bir eşleşmenin kazanma olasılığını ya da hangi oyuncunun ekleneceğini hesaplamak, yalnızca bir rakibin kadrosuna ve diğer takımların zayıf noktalarına göre hamle yapmayı kolaylaştırır. Bu yüzden Tahmin sekmesi kaldırıldı.
- **AI yorumu sayıları değiştirebilir.** Dil modeli istatistik hesaplamakta ve karşılaştırmakta hata yapabilir; bu uygulamada sayılar koddan çıkar ve gerçek veriyle Yahoo'nun resmi skorlarına karşı kontrol edilir.
- **Yorum, veri kadar kısıtlı olmalı.** Ya Olsaydı?, takas ve sıralamalar kendi başına bir yorum içermez; kullanıcı kendi değerlendirmesini yapar.

## Geliştirme

```bash
cd web
npm run dev        # http://localhost:5173, veriyi 8000'deki senkron uygulamasından alır
npm test           # motor testleri (vitest)
npm run build      # tip kontrolü + derleme
```

```bash
.venv/bin/python -m pytest      # senkron uygulamasının testleri
```

| Yol                                           | Görevi                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `web/src/engine/core.ts`                      | Saf hesaplama: kategori karşılaştırma, z-skor, takas etkisi, hafta tekrarı               |
| `web/src/engine/data.ts`                      | Lig dosyasına erişim                                                                     |
| `web/src/engine/analysis.ts`, `rankings.ts`   | Draft/transfer değerleri, güç sıralaması, puan durumu                                    |
| `web/src/engine/fixture.ts`                   | Fikstür şansı: başka fikstürler, rakip sıraları, fikstür değişimi                        |
| `web/src/engine/history.ts`                   | Eski sezonların listesi, "Tüm sezonlar" tablosu ve playoff geçmişi                       |
| `web/src/engine/playoffs.ts`                  | Playoff eşleşme ağacı, maç skorları ve son sıralama                                      |
| `web/src/engine/leaders.ts`                   | Kategori liderleri (oyuncular ve menajerler)                                             |
| `web/src/engine/wrapped.ts`                   | 2026 Paketlenmiş: bir takımın takvim yılı, iki sezona yayılan                            |
| `web/src/wrapped/`, `web/src/flags.ts`        | Paketlenmiş hikâyeleri, metinleri, hikâye görseli ve yayın bayrağı                       |
| `web/src/engine/api.ts`                       | Sekmelerin kullandığı sorgular                                                           |
| `web/src/tabs/`                               | Her sekme ayrı bir bileşen                                                               |
| `web/src/pages.json`, `route.ts`, `Nav.tsx`   | Sayfa listesi (adres, ad, önizleme açıklaması), adresler ve menü                         |
| `web/scripts/pages.mjs`, `scripts/og.py`      | Sayfa başına HTML (bağlantı önizlemesi) ve önizleme görselleri; Vercel yönlendirmesi     |
| `web/src/share.ts`, `poster.ts`, `posters.ts` | Paylaşılabilir görseller                                                                 |
| `web/tests/`                                  | Motor testleri; `fixtures/small-league.json` uydurma küçük bir lig ve beklenen sonuçları |
| `backend/imported.py`, `backend/app.py`       | Senkron alıcısı ve veri dosyası                                                          |
| `backend/history.py`                          | Geçmiş sezon dosyaları (`data/history/`) ve listesi                                      |
| `extension/`                                  | Chrome eklentisi                                                                         |

Motor ilk olarak Python'da yazılmıştı; TypeScript'e taşınırken gerçek lig verisindeki 72 sorgunun sonucu eski Python sonuçlarıyla birebir karşılaştırıldı. `web/tests/golden.test.ts` bu karşılaştırmayı yapar (kayıt özel veri içerdiği için repoda değildir).

## Bilinen sınırlar

- Yalnızca kategori ligleri (H2H Categories) desteklenir; yalnızca 9 kategorili bir ligde denendi.
- Eklenti Yahoo'nun sayfa yapısına ve İngilizce arayüzüne bağlıdır; Yahoo tasarımı değiştirirse güncellenmesi gerekir. Otomatik sayfa okumak Yahoo'nun kullanım koşullarında gri bir alandadır; eklenti yalnızca kendi ligini, yavaş ve elle başlatıldığında okur.
- Serbest oyuncuların yalnızca sezon ortalamaları vardır. Ya Olsaydı? sekmesinde yalnızca o gün bir takımın kadrosunda olan oyuncular kullanılabilir.
- Takas sonrası takım gücü, kadrodaki oyuncuların maç başı ortalamalarının toplamıdır; haftalık maç sayısı ve oynama süresinin yeniden dağılımı hesaba katılmaz.
- Eski haftalarda Yahoo'nun resmi toplamlarıyla 1–2'lik istatistik farkları olabilir (skoru değiştirmez).
- Geçmiş sezonlarda haftalık toplamlar Yahoo'nun maç sayfalarındaki resmi rakamlardır; günlük kutu skorlarının toplamındaki küçük düzeltme farkları burada yoktur. Tablolar playoff hariç normal sezonu kapsar: lig ayarlarında playoff haftaları okunamazsa, her takımın tam bir eşleşmesi olan haftalar normal sezon sayılır.
- Geçmiş sezonlarda sakat gün olarak yalnızca IL yuvası sayılır: eski sayfalardaki sakatlık etiketi o günün değil bugünün durumunu gösterebilir. Oyuncunun o günkü NBA takımı okunamazsa o gün kaçırılan maç sayılmaz.
- Playoff: eşleşmeler ve skorlar Yahoo'nun playoff haftalarındaki maçlarından ve haftalık toplamlarından gelir (eski sezonlarda playoff günleri okunmaz). Normal sezon sırası sitenin hesabıdır (H2H kategori oranı); Yahoo'nun eşitlik bozma kuralı farklı olabileceği için kimin playoff'a girdiği ve kimin bay geçtiği oynanan maçlardan okunur. Kategoride berabere biten bir playoff maçında üst sıradaki takım tur atlamış sayılır (Yahoo'nun playoff eşitlik kuralı okunmuyor). Okunmuş dört eski sezonda hesaplanan son sıralama Yahoo'nun sezon sonu sıralamasıyla birebir aynı.
- Fikstür Şansı: başka fikstürler, ligin gerçek fikstüründeki yerlerin takımlara yeniden dağıtılmasıyla üretilir; yani tekrar eşleşmelerin düzeni korunur. 7 takıma kadar bütün dağılımlar, daha büyük liglerde sabit tohumlu 10.000 rastgele dağılım denenir (sayfa her açılışta aynı sayıları gösterir). "En iyi" ve "en kötü" sıra denenen fikstürler içindir. Yalnızca biten normal sezon haftaları sayılır.
- Kategori liderleri: sıralamaya en çok maç oynayanın en az yarısı kadar maç oynayanlar girer. Yüzde kategorilerinde bunların ortanca deneme sayısı (maç başı), top kaybında ortanca süre de şarttır; az oynayan biri bu kategorilerde lider görünmesin diye. Son 30/14/7 gün ortalamaları yalnızca kadrodaki oyuncular için okunur, serbest oyuncular yalnızca sezon ortalamasında vardır. Eski sezonlarda yalnızca sezon ortalaması var.
- Yahoo bazı eski sezonlarda menajeri "--hidden--" diye gizler. Gizli menajer ad yokmuş gibi okunur (hepsi tek bir menajer sayılmasın diye). Doğru adlar elle `data/history/managers.json` dosyasına yazılır: `{"seasons": {"<lig no>": {"<takım no>": "Menajer"}}}`. Site eski sezonları yüklerken bunu uygular; sezonu eklentiyle yeniden okumak bu dosyayı silmez. Aynı adlı iki farklı kişi farklı yazılmalı (ör. "Kaan R.").
- "Tüm sezonlar" sezonları menajer adına göre birleştirir. Menajer adı Yahoo'nun takımlar sayfasından okunur; bir sezonda okunamazsa takım adına göre birleştirilir. "Yahoo sırası" Yahoo'nun o sezon için gösterdiği puan durumudur (playoff sonuçlarını içerebilir).
- 2026 Paketlenmiş:
  - Eski sezonların playoff günleri okunmaz. Bu yüzden 2025-26 playoff maçları rekora ve kategori sayılarına girer, oyuncu sayılarına girmez; sayfa bunu ayrıca yazar.
  - Oyuncu değeri her sezonda o sezonun ölçüsüyle hesaplanır, sonra toplanır.
  - Ligle karşılaştırmada da aynı kural geçerli: her takımın oyuncu sayıları yalnızca günleri okunan maçlardan gelir, yani 2025-26 playoff maçları hiçbir takımın oyuncu sayılarına girmez. Sezonlardan yalnızca birinde oynayan takım, karşılaştırmaya o sezonun sayılarıyla girer.
  - Eski sezon dosyalarında çoğu oyuncunun NBA takımı ve pozisyonu yok. Görünen takım ve pozisyon, bilgiyi içeren en yeni sezondan gelir.
  - Menajerler adla eşleştirilir. Aynı adı taşıyan iki menajer varsa takım numarasına ve takım adına bakılır.
