---
name: capraz-atif-denetimi
description: Dilekce, istinaf, temyiz, savunma veya mutalaa teslim edilmeden once metindeki her ictihat ve kanun atfini ayri ayri, birbirinden bagimsiz denetcilerle dogrular; ardindan supheci bir ikinci denetciyle "destekliyor" sonuclarini sinar. Kullanici "atiflari kontrol et", "son kontrol", "teslime hazir mi", "imzadan once bak" dediginde ya da bes veya daha fazla atif iceren bir dilekce tamamlandiginda kullan.
---

# Capraz atif denetimi

Tek bir calisma icinde on atfi sirayla kontrol etmek, yedinci atiftan sonra ozensizlesir:
butun kararlar ayni baglamda birikir, "tekrar kontrol et" talimati yogunlukta atlanir.
Bu yontem kontrolu talimata degil yapiya baglar. Her atif kendi temiz baglaminda,
yalnizca kendisine ait bilgiyle denetlenir; olumlu sonuclar ikinci bir gozden gecer.

Yargi PRO'nun `11-8-atif-dogrulama` ve `11-10-emsal-karar-okumasi` skill'leri tek bir atfin
nasil dogrulanacagini anlatir. Bu skill o yontemi her atif icin ayri bir alt ajanda calistirir.

## 1. Atif tablosunu cikar

Metni bastan sona oku ve her atif icin bir satir yaz:

| No | Atif (kunye ya da kanun ve madde) | Metinde dayandigi cumle | Bulundugu bolum |

- Ictihat: daire, esas no, karar no, karar tarihi metinde nasil yaziliysa oyle.
- Mevzuat: kanun adi ve numarasi, madde, varsa fikra ve bent.
- Ayni karara iki farkli iddia icin atif yapilmissa iki ayri satir ac.
- Metinde kunyesi olmayan "Yargitay'in yerlesik ictihatlari" gibi genel atiflari ayri listele;
  bunlar ya somut bir kararla desteklenmeli ya da metinden cikarilmalidir.

## 2. Her atif icin ayri denetci

Her satir icin Agent araciyla ayri bir alt ajan baslat. Bagimsiz olduklari icin hepsini tek
mesajda, paralel baslat. Alt ajana yalnizca o satiri ver; dilekcenin tamamini, diger atiflari
ve kendi kanaatini verme. Alt ajanin gorevi:

1. Ictihat ise kararı Yargi PRO ile bul (`ictihat_ara`, kunye ile) ve tam metnini
   `ictihat_getir` ile ac. Uzun kararda butun sayfalari oku.
   Kanun maddesi ise `mevzuat_getir` ile guncel metni al; yururluk ve degisiklik durumunu not et.
2. Kunyeyi tam metinden dogrula: daire, esas no, karar no, karar tarihi.
3. Dilekcedeki cumleyi destekleyen pasaji tam metinden kelimesi kelimesine aktar.
4. Su sorulari cevapla: Pasaj kararin hukmu tasiyan gerekcesinde mi, yoksa ilk derece veya
   taraf beyaninin aktarildigi kisimda mi? Karar bozma mi onama mi, bu fark iddiayi etkiliyor mu?
   Kararin olayi bizim olayimizdan ayrisiyor mu? Karar tarihinden sonra ilgili madde degismis mi?
5. Sonucu su bicimde dondur:
   `DESTEKLIYOR | KISMEN | DESTEKLEMIYOR | KUNYE HATALI | BULUNAMADI`,
   dogru kunye, aktarilan pasaj, gerekce (iki uc cumle).

Alt ajana kesin kural olarak yaz: bulamadigi karari veya maddeyi var saymayacak,
benzer bir kararla degistirmeyecek, "BULUNAMADI" yazacak.

## 3. Supheci ikinci goz

"DESTEKLIYOR" ve "KISMEN" donen her satiri tek bir supheci alt ajana ver: dilekcedeki cumle,
aktarilan pasaj ve gerekce. Gorevi bu sonuclari curutmeye calismaktir:

- Dilekce karari oldugundan genis mi anlatiyor? ("bu tur davalarda" yerine "bazi hallerde",
  "her zaman" yerine "kural olarak" gibi farklar)
- Pasaj obiter mi, karsi oy mu, aktarilan taraf beyani mi?
- Karar daha sonra Hukuk Genel Kurulu, Ceza Genel Kurulu, Ictihadi Birlestirme ya da AYM
  kararıyla asilmis olabilir mi? Supheliyse Yargi PRO ile kisa bir arama yap.

Supheci ajan pasajlar elinde oldugu icin kararlari yeniden acmaz; yeniden acmasi yalnizca
pasajin baglami belirsizse gerekir (her `ictihat_getir` cagrisi kotadan duser).
Supheci ajanin itiraz ettigi satir "KISMEN"e iner ve gerekcesi tabloya yazilir.

## 4. Rapor ve duzeltme

Kullaniciya su tabloyu ver:

| No | Atif | Sonuc | Dogru kunye | Destekleyen pasaj (kisa) | Yapilacak |

Ardindan:
- KUNYE HATALI: metindeki kunyeyi tam metinden dogrusuyla degistir.
- KISMEN: cumleyi kararin gercekten soyledigi kadarina daralt.
- DESTEKLEMIYOR ve BULUNAMADI: atfi metinden cikar; yerine yenisi gerekiyorsa once
  yeni karar bulunur, bu skill o satir icin yeniden calistirilir.

Butun satirlar DESTEKLIYOR olmadan metni "teslime hazir" sayma. Duzeltilen metni yazdiktan
sonra sapkali harf ve kalip ifade denetimini yapan kanca da devrededir.

## Maliyet

Atif sayisi kadar alt ajan ve tam metin cagrisi yapilir. Daha once acilmis kararlar
onbellekten gelir. Uc veya daha az atifli kisa metinlerde alt ajan kullanmadan ayni adimlari
tek baglamda uygulamak yeterlidir.
