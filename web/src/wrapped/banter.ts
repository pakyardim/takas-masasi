import type { WAwardId, WFinish, WRank, WRival } from "../engine/wrapped";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export const pick = (seed: string, id: string, ...xs: string[]) => xs[hash(`${seed}|${id}`) % xs.length];

export const isFirst = (r: WRank | null | undefined) => !!r && r.rank === 1 && !r.tied;
export const isLast = (r: WRank | null | undefined) => !!r && r.of > 1 && r.ahead === 0 && !r.tied;

export const REACTIONS = {
  lol: ["Yarma", "Güldürme", "Çatlatma", "Kanırtma", "Anırtma", "Zortlatma", 
    "Patlatma", "Öldürme", "Böğürtme", "Sıçtırtma", "Ossurtma", "Çayı püskürttürme"],
  wow: ["Kükretme", "Gümletme", "Gümbürdetme", "Bağırtma", "Dehletme", "Çüşletme"],
  sad: ["Hönkürtme", "Bağırtma", "Öldürme"],
};
const KINGS = ["king", "kingo", "baba", "hoca"];

export type Band = "second" | "top" | "mid" | "low" | "nearLast";
export function band(rank: number, of: number): Band {
  const third = Math.ceil(of / 3);
  return rank === 2 ? "second" : of > 3 && rank === of - 1 ? "nearLast" : rank <= third ? "top" : rank > of - third ? "low" : "mid";
}

export function banter(seed: string) {
  const p = (id: string, ...xs: string[]) => pick(seed, id, ...xs);
  const react = (kind: keyof typeof REACTIONS, id: string) => `${p(`r:${id}`, ...REACTIONS[kind])} ${p(`k:${id}`, ...KINGS)}.`;
  const lol = (id: string) => react("lol", id), wow = (id: string) => react("wow", id), sad = (id: string) => react("sad", id);
  return {
    // ---- hello
    hello: (manager: string, team: string) => (manager
      ? p("hello", `Selam ${manager} king`, `Otur ${manager}, konuşacağız`, `Hoş geldin ${manager} kingo`) : team),
    intro: (two: boolean, matches: number, players: number) => `${two ? "İki yarım sezon, tek bir yıl. " : ""}${matches} eşleşme, ${players} oyuncu, sıfır bahane. `
      + p("intro", "Hazırsan başlıyoruz kingo. Değilsen de başlıyoruz.", "Yılın hesabını kesiyoruz kingim; fiş en sonda."),

    // ---- the record
    record: (W: number, L: number) => {
      const share = W + L ? W / (W + L) : 0.5;
      if (W && !L) return `Yenilgi yok ananın a. Ya çok iyisin ya lig çok kötü. ${wow("rec")}`;
      if (L && !W) return `Tek galibiyet yok amk bu nasıl bir şey ${sad("rec")}`;
      if (share >= 0.65) return p("rec+", `Ligi babanın çiftliği gibi gezmişsin olum ${wow("rec")}`, "Dolamışın milletin boynuna valla bu nedir");
      if (W > L) return p("rec", "Yılı artıda kapattın. Ucundan da olsa artı artıdır king.", "Artıdasın ama götü de kaldırma kingim, daha kupa görmedik.");
      if (share <= 0.35) return p("rec-", `Bune amk ara sıra start active yapaydın bari. ${lol("rec")}`, `Rekor rekor değil yardım çağrısı amq ${lol("rec")}`);
      if (W < L) return p("rec<", "Rekor ekside. \"Şanssızdım\" diye ağlamadan önce kendine SokSok Palut muyum diye sor", "Ekside kapattın. Bahaneni hazırla king, sıra ona da gelecek.");
      return "Ne artı ne eksi. Tam bir \"idare eder\" yılı. Heyecandan öldürme king.";
    },
    noStreak: "Yıl boyunca üst üste iki hafta kazanamamışsın yarma amk",

    // ---- the big numbers
    points: (r: WRank) => (isFirst(r) ? `Baba valla eşleşme başına sayıda ligin zirvesindesin: ${r.of} takımın hepsinden fazla. ${wow("pts")}`
      : r.rank === 1 ? "Eşleşme başına sayıda zirveyi paylaşıyorsun. Paylaşmak güzeldir king."
      : isLast(r) ? `Eşleşme başına sayıda ligin sonuncususun: ${r.behind} takımın hepsi senden fazla atıyor. Fantezi oyununda savunma takımı mı kurdun amk`
      : `Eşleşme başına sayıda ligde ${r.rank}. sıradasın: ${r.ahead} takımı sikmişin, ${r.behind} takım da sana çakmış. ` + {
        second: "Zirveye bir adım kalmış; o bir adım da hep kalır zaten king.",
        top: "Üst sıralardasın, fena top sektirmiyorsun hoca.",
        mid: "Tam orta sıra: ne övülür ne gömülür, tuzsuz çorba gibisin kingo.",
        low: "Alt sıralara demir atmışsın baba, skor tabelası seni tanımıyor.",
        nearLast: "Sonunculuktan tek takımla yırtmışsın, ona bir çay ısmarla king.",
      }[band(r.rank, r.of)]),

    // ---- the players
    usedLead: p("used", "Herkesi kesip biçtin, bir tek babaya dokunamadın:", "Kadro değişti, haftalar geçti. Baba hep mesaideydi:"),
    usedEvery: (every: number) => `Aktif kadronda oynanan her ${every} maçtan biri onundu. Mesai yazsa haklı king.`,
    usedFirst: "Ligde kimse bir oyuncusunu bu kadar çalıştırmadı. Sömürme king.",
    mvpLead: (same: boolean) => (same ? "Hem en çok oynayan, hem takımı taşıyan. Bizzikoya sorarsan gerisi figüran:" : "Ama bizzikoya sorarsan takımı asıl sırtlayan başka biri:"),
    mvpShare: (share: number) => `Aktif kadronun attığı sayıların bu kadarı onun.${share >= 0.22 ? " O olmasa bu cortlamıştın kingo" : ""}`,
    mvpsHead: (r: WRank) => (isFirst(r) ? "Ligin en iyi MVP'si senin. Buyur, böbürlen king."
      : r.rank === 1 ? "Ligin en iyi MVP'si unvanı paylaşılıyor."
      : isLast(r) ? `Ligin ${r.of} MVP'si arasında seninki sonuncu. WNBA MVP'si olmasın amg ${lol("mvps")}`
      : `Ligin ${r.of} MVP'si arasında seninki ${r.rank}. sırada. ` + {
        second: "Gümüş madalyalı MVP: birincinin gölgesinde serin serin.",
        top: "Üst raftan bir MVP, lafını ettirmez hoca.",
        mid: "eh yani. Listede var işte, yoklamada el kaldırmış.",
        low: "Alt sıralardan sesleniyor. MVP dediğin bu mu olum?",
        nearLast: "Sonuncudan bir basamak yukarıda. Teselli ikramiyesi kingo.",
      }[band(r.rank, r.of)]),
    mvpsDetail: (r: WRank, them: string, gap: string) => (isFirst(r) ? `İkinci sıradaki ${them} ${gap} geride. Dikiz aynasına bakmana gerek yok kingo.`
      : r.rank === 1 ? `${them} ile aynı değerde.`
      : `Zirvede ${them}: seninkinden ${gap} fazla. Kudurma king.`),
    top5: (r: WRank, mine: string, team: string, theirs: string) => (isFirst(r)
      ? `Bu beşin toplam değeri ${mine}: ligin en güçlü beşlisi. En yakını ${team}: ${theirs}. ${wow("top5")}`
      : isLast(r) ? `Bu beşin toplam değeri ${mine}: ${r.of} takım arasında sonuncu. Beşli değil, beş kişilik özür. Zirvede ${team}: ${theirs}. ${lol("top5")}`
      : `Bu beşin toplam değeri ${mine}: ${r.of} takım arasında ${r.rank}. sırada. Zirvede ${team} baba var maalesef: ${theirs}. ` + {
        second: "Bir basamak kalmış; yaklaştın ama yaklaşmak sayılmıyor king.",
        top: "Yine de sağlam beşli, hakkını yemeyelim hoca.",
        mid: "Orta karar bir beşli: düğün salonu orkestrası gibi, iş görür.",
        low: "Bu beşliyle halı sahada bile zorlanırsın baba.",
        nearLast: "Sonunculuktan kıl payı kurtulmuş bir beşli kingo.",
      }[band(r.rank, r.of)]),

    // ---- the game of the year
    gameLead: (when: string, name: string) => p("game", `${when} ${name} kafayı yedi:`, `${when} ${name} sahneyi aldı, soktu çıkardı:`),
    gameWeek: (opp: string, score: string, result: "W" | "L" | "T") => `O hafta: ${opp} karşısında ${score} `
      + (result === "W" ? `galibiyet. ${opp} o geceyi hâlâ unutamadı. ${wow("game")}` : result === "L" ? `mağlubiyet. Evet, buna rağmen kaybettin, eşşeğimdir ki. ${lol("game")}` : "beraberlik. Bu performansla bile. Çatlatma king."),
    gameFirst: "Ligde yılın en iyi tek maçı da bu. Bir geceliğine kral sendin be king",

    // ---- the bench
    benchNone: "Yedekteyken oynanan tek bir maç bile yok. Ya fena start active köpeğisin ya da kadron hep sakattı",
    benchLead: p("bench", "Oynatmasını bilene oyuncu çok king.", "Tamam Adem Gümüş reyiz 30 takımı aynı günde oynatan bir eşşek ama arada bi start active de bas be amq"),
    benchBest: (when: string, name: string, line: string) => `En acısı: ${when} ${name} yedekteyken ${line} yaptı. Sen o sırada kim bilir napıyodun`,
    benchMost: (name: string, games: number) => `Kulübenin demirbaşı: ${name}, ${games} maçını yedekte geçirdi. Minder şeklini aldı. ${lol("bench")}`,
    /** r counts points left on the bench, the most first */
    benchRank: (r: WRank, team: string, theirs: string) => (r.behind === 0 && !r.tied
      ? `Ligde kulübede en çok sayı çürüten menajer sensin. Bu da bir birincilik king. İkinci ${team}: ${theirs} sayı.`
      : r.ahead === 0 && !r.tied ? `Ligde kulübede en az sayı bırakan sensin: hocamızsındır valla hakkını verelim. En çok ${team} bıraktı: ${theirs} sayı.`
      : `Kulübede en az sayı bırakan ${r.ahead + 1}. takım sensin (${r.of} takım). En çok ${team} bıraktı: ${theirs} sayı. ` + {
        second: "Diziliş işinde ligin ikinci en titizisin, az kalmış hoca.",
        top: "yine fena deilsin",
        mid: "Ne titiz ne dağınık: arada bir uyuyakalmışsın kingo.",
        low: "Bayağı sayı çürütmüşsün baba; start active'e basmak bedava.",
        nearLast: "Sayı çürütmede ligin ikincisisin; birinciliği kıl payı kaçırdın king.",
      }[band(r.ahead + 1, r.of)]),

    // ---- moves and trades
    movesNone: (inYear: string) => `${inYear} kadroya hiç dokunmadın oyunu oynadın mı amk`,
    movesRank: (rank: number, of: number) => (rank === 1 ? `Olum bu kadar hamle manyak mısın 11:00'e alarm mı kuruyosun ${lol("moves")}`
      : rank === of && of > 1 ? `Eklemede ligin sonuncususun (${of} menajer). Uygulamayı ayda bir mi açıyorsun king`
      : `Eklemede ligde ${rank}. sıradasın (${of} menajer). ` + {
        second: "Birinciyi geçemedin ama waiver'ı sen de rahat bırakmamışsın king.",
        top: "Parmakların durmuyor hoca, waiver'da kiracısın.",
        mid: "Ne az ne çok: aklına geldikçe bakıyorsun kingo.",
        low: "Kadroyu turşu gibi kurup bırakmışsın baba.",
        nearLast: "Senden az hamle yapan tek kişi var; o da herhalde şifresini unuttu king.",
      }[band(rank, of)]),
    arrivalLead: (value: number) => (value > 0 ? "Bizzikoya göre gelenler içinde en çok işe yarayan:" : "Gelenlerin en iyisi bile bu kingo:"),
    arrivalNone: "Getirdiklerinin hiçbiri aktif kadroda sahaya çıkmadı. Koleksiyon mu yapıyorsun king?",
    arrivalFirst: "Ligin en iyi transferi de bu. Kimse uyanmadan kapmışın piçimdir",
    noTrade: (inYear: string, when: string) => `${inYear} takas yapmadın: ne kazık attın ne kazık yedin king. Ligin en tek taraflı takası ${when} tarihliydi:`,
    tradeGap: (diff: number, partners: string, gap: string) => (Math.abs(diff) < 0.05 ? "Şimdiye kadar iki taraf da aynı değeri aldı. Sıkıcı ama adil king."
      : diff > 0 ? `Şimdiye kadar fark senin lehine: ${gap} değer. ${partners} eşşeğime koymuşsun. ${lol("trade")}`
      : `Şimdiye kadar fark ${partners} lehine: ${gap} değer. bu takasa nasıl okey oldun amg eşşeğimdir ki`),

    // ---- categories
    catBest: (name: string, won: number, lost: number) => `${name}: ${won} galibiyet, ${lost} mağlubiyet. Bu kategoride sana bulaşan pişman oldu king.`,
    catWorst: (name: string, rec: string) => `Kanayan yaran: ${name} (${rec}). Rakipler burayı ezberledi kingo.`,

    // ---- the biggest win and the heartbreak
    bigWin: (opp: string, lost: number, tied: number, same: number) => (!lost && !tied ? `${opp} tek kategori bile alamadı. Ayıp denen bir şey var king.`
      : same > 1 ? `Bu skoru yıl içinde ${same} kez yaptın; en ezicisi buydu. ${wow("win")}`
      : `Yılın en net galibiyeti. ${opp} baba o haftayı hafızasından sildi; sen silme kingo.`),
    noLoss: (inYear: string) => `${inYear} tek bir eşleşme bile kaybetmedin. Bu hikâyeyi boş geçiyoruz king, tadını çıkar.`,
    heart: (byOne: boolean, playoff: boolean) => (byOne ? `Tek bir kategori. Hepsi bu. ${sad("heart")}` : "Yılın en yakın mağlubiyeti. Yakın, ama yine de çakmış sana kingo.")
      + (playoff ? " Üstelik playoff maçıydı amk şunu alsan belki de şampiyondun" : ""),
    heartGap: (gap: string, opp: string) => `Fark: yalnızca ${gap}. ${opp} hala grupta kafa sikiyo aq`,

    // ---- rivals
    rival: (x: WRival, kind: "nemesis" | "favorite") => (kind === "nemesis"
      ? (x.rec[1] > x.rec[0] ? " Göte bala da olsa yeniyo işte seni." : " Yine de en çok zorlandığın rakip bu.")
      : (x.rec[0] > x.rec[1] ? " Adını fikstürde görünce keyfin yerine geliyor king." : "")),

    // ---- how a season ended
    finish: (f: WFinish): string | null => {
      if (f.champion) return "Kupa sende king. Bir yıl boyunca grupta son sözü söyleme hakkı da.";
      if (f.place == null) return null;
      const last = f.n > 1 && f.place === f.n;
      const where = band(f.place, f.n);
      if (f.kind === "now") {
        return f.place === 1 ? "Yıl biterken lidersin hoca. Ekran görüntüsünü al, lazım olur." : last ? "Yıl biterken sonuncusun baba yarma ya. Neyse yeni yıl, yeni umut. Belki." : {
          second: "Yıl biterken ikincisin: liderin ensesinde, nefesin kokuyor amq.",
          top: "Yıl biterken üst sıralardasın. Düşmeden tut hoca.",
          mid: "Yıl biterken tam ortadasın: ne playoff garanti ne dip. Gri bölge baba.",
          low: "Yıl biterken alt sıralardasın. Yukarısı kalabalık baba, aşağısı sen.",
          nearLast: "Yıl biterken sondan ikincisin. Arkanda tek kişi var, ona sıkı sarıl hoca.",
        }[where];
      }
      if (last) return "Sonunculuk da bir derecedir kingo. Dibi de birinin tutması lazım.";
      if (f.kind === "final" && f.place === 2) return `Finalde kaybetmek. En acıtanı bu; geçer mi, geçmez. ${sad("final")}`;
      if (f.kind === "final" && !f.playoff) return "8 takımlı ligde Playoff'u dışarıdan izledin amg osurtma.";
      if (f.kind === "final" && f.place === 3) return "Kürsünün son basamağı. Bronz da madalya king, kimsenin sikinde olmasa da.";
      if (f.kind === "final") return "Playoff'a girdin, çıkışı da çabuk buldun baba chicago bulls musun";
      // a season whose playoffs were not read: the regular-season place
      return { second: "Normal sezonu ikinci bitirdin; birincinin egzozunu koklaya koklaya king.", top: "Normal sezonu üst sıralarda bitirdin, hakkını verelim hoca.",
        mid: "Normal sezonu ortalarda bitirdin: ne sevindirdin ne üzdün kingo.", low: "Normal sezonu alt sıralarda bitirdin. Olur öyle baba, hep sana olur.",
        nearLast: "Normal sezonu sondan ikinci bitirdin; sonuncuya teşekkür et king." }[where];
    },

    // ---- luck
    luck: (value: number) => (value > 0.25 ? "Kura senden yanaydı balının amk. her hafta herkesle oynasaydın daha az galibiyetin olurdu. Komisyonere bir teşekkür borçlusun kingo."
      : value < -0.25 ? "Kura sana küstü: her hafta herkesle oynasaydın daha çok galibiyetin olurdu. Ağlamakta haklısın king"
      : "Ne şanslı ne şanssız: tam hak ettiğin kadar. Bahane yok kingo."),
    sweeps: (n: number) => `${n} haftada ligdeki herkesi yenecek bir takım çıkardın. Keşke her hafta öyle olsaydı`,

    // ---- the league's awards: `mine` when the reader is the winner
    awardsIntro: (n: number) => `${n} ödül var, kupa yok. Laf var. ` + p("awards", "Kim neyle anılacak, bizziko tek tek sayıyor king.", "Sıradaki hikâyeler bütün lig için aynı kingo: kaçış yok."),
    award: (id: WAwardId, mine: boolean, name: string): string => ({
      dolsuz: mine ? `Ödül sende king. Kaybetmek var, bir de senin gibi kaybetmek var. ${lol("a:dolsuz")}`
        : `${name} kaybederken yarım iş yapmamış: tam gömülmüş. ${lol("a:dolsuz")}`,
      kasap: mine ? `Kasap sensin baba. Kazanınca kemik bırakmıyorsun. ${wow("a:kasap")}`
        : `${name} kazanınca kemik bırakmamış. Rakibe acımak yok valla ${wow("a:kasap")}`,
      aglak: mine ? `Ağlak sensin kingo: hep kıl payı, hep "az daha". Mendil bizden. ${sad("a:aglak")}`
        : `${name} hep kıl payı kaybetmiş. "Az daha alıyordum" diye ağlamaya en çok hakkı olan o. ${sad("a:aglak")}`,
      balli: mine ? `Ballı sensin king. Rekorunun bir kısmı fikstürün ikramı; şükret. ${lol("a:balli")}`
        : `Fikstür ${name} için çalışmış. Gitsin bir piyango bileti alsın. ${lol("a:balli")}`,
      bahtsiz: mine ? `${sad("a:bahtsiz")} bahtsız sensin. Bu konuda ağlamak serbest. `
        : `${name} her hafta ligin en formda takımına denk gelmiş. Kısmet baba. ${sad("a:bahtsiz")}`,
      essek: mine ? `Eşşek sensin king: kulübede en çok sayıyı sen çürüttün. Start active'e basmak bedava. ${lol("a:essek")}`
        : `${name} kulübede sayı çürütmekte rakip tanımamış. Start active'e basmak bedava olum. ${lol("a:essek")}`,
      amele: mine ? `Amele sensin king: kimse senin kadar maç oynatmadı. Emeğe saygı. ${wow("a:amele")}`
        : `${name} start active'in hakkını vermiş: amele gibi çalışmış, helal. ${wow("a:amele")}`,
      hoca: mine ? `Hoca sensin king. Hamlelerin bu kadar kategori getirdi; ders ver bunlara.}`
        : `${name} waiver'ı kitap gibi okumuş. Ders versin hoca.}`,
      tursucu: mine ? `Turşucu sensin kingo. Kavanozu bir aç, hava alsın. ${lol("a:tursucu")}`
        : `${name} kadroyu turşu gibi kurup kavanozu kapatmış. Waiver onu özledi. ${lol("a:tursucu")}`,
      kazikci: mine ? `Kazıkçı sensin king. Takas teklifin gelince herkes iki kere düşünsün. ${lol("a:kazikci")}`
        : `${name} ile el sıkışan parmaklarını saysın. ${lol("a:kazikci")}`,
    })[id],
    /** the reader's own place in an award he did not win; roast: an award nobody wants */
    awardYou: (roast: boolean, rank: number, of: number, value: string): string => {
      const head = `Sen ${rank}. sıradasın (${of} takım): ${value}. `;
      if (rank === of) return head + (roast ? "Bu ödüle en uzak sensin; iyi haber king." : "Bu ödül sana uğramaz baba.");
      return head + (roast ? {
        second: "Ödülü kıl payı kaçırdın; sevin mi üzül mü, sen bilirsin kingo.",
        top: "Tehlikeli bölgedesin king, seneye senin olabilir.",
        mid: "Ne bulaşmışsın ne kurtulmuşsun kingo.",
        low: "Bu ödülden uzaksın, rahat ol hoca.",
        nearLast: "Neredeyse en temizi sensin baba.",
      } : {
        second: "Ödülü kıl payı kaçırdın. Kudur king.",
        top: "Kürsüye yakınsın hoca, az kalmış.",
        mid: "Ne var ne yok; ortalardasın kingo.",
        low: "Bu ödül sana biraz uzak baba.",
        nearLast: "Arkanda tek kişi var; ödülü rüyanda gör king.",
      })[band(rank, of)];
    },
    /** on the record story: the awards the reader won ("Yılın Bahtsızı ve Yılın Ağlağı") */
    won: (titles: string) => `Bu yıl lig seni ${titles} seçti. Töreni sona sakladık king.`,
    kazikYiyen: (name: string, value: string, mine: boolean) => `Kazığı yiyen: ${name} (${value}).${mine ? " Evet baba, sensin. Geçmiş olsun." : ""}`,

    // ---- goodbye
    bye: p("bye", "hadi seneye görüşürük", "görüşürüz king", "hoşçakal kingo", "seneye görüşürüz baba"),
  };
}
