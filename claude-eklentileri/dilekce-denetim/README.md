# dilekce-denetim

Claude bir dosyaya yazmadan ya da disariya arama gondermeden once calisan denetim ve
teslim oncesi atif denetimi becerisi.

## Kanca (her yazmada kendiliginden)

Kurala uymayan islem durdurulur; mesaj Claude'a gider, Claude metni duzeltip yeniden yazar.

**Yazilan metinler** (.txt, .md gibi metin dosyalari; program ve web dosyalari haric):
- sapkali "a" harfi,
- `KALIPLAR` listesindeki ifadeler ("önemle belirtmek gerekir ki", "ayrıca belirtmek isteriz ki"; ayrica metinde yapay zekaya, kullanilan araca dair ifade),
- **kunye denetimi:** metne yeni giren her esas/karar cifti oturum kaydinda aranir.
  Karar `ictihat_getir` ile tam metinden acilmamissa ya da hicbir kaynakta gorunmuyorsa
  yazma durdurulur. Kullanicinin mesajinda veya okunan dosyalarda gecen numaralar
  (dosyanin kendi esas/karar numarasi gibi) serbesttir; yalniz esas numarasi denetlenmez.

**Disari giden aramalar** (Yargi PRO araclari, web aramasi, web sayfasi okuma):
T.C. kimlik numarasi (dogrulama algoritmasiyla), cep telefonu, IBAN.

Sinirlar: kisi adlarini yakalamaz; AYM basvuru numaralarini ve kanun maddelerini kunye
denetimine katmaz; metni Python betigiyle ureten islemlerde (or. UDF uretimi) metni goremez.

## Beceri: capraz-atif-denetimi

Teslimden once her atfi ayri bir alt ajanda tam metinden dogrular, olumlu sonuclari supheci
ikinci bir ajana sinatir ve duzeltme tablosu verir. "Atiflari kontrol et", "son kontrol",
"teslime hazir mi" dendiginde calisir.

## Beceri: hakim-gozuyle-okuma

Taslagi dosyayi hic bilmeyen bir alt ajana (hakim gibi) okutur; talep sonucu, vakia-delil
baglantisi ve dayanak metinden tek basina anlasiliyor mu diye olcer, bosluklari tabloyla verir.

## Beceri: varsayim-notu

Sohbetteki hukuki gorus, sure hesabi veya strateji cevaplarinin sonuna, cevabin dayandigi
teyitsiz varsayimlari (en fazla uc madde) ekler. Belge metinlerine eklenmez.

## Alt ajan: uslup-denetcisi

Taslagi yazandan ayri, temiz bir baglamda okur; metnin makineyle uretildigini belli eden
izleri (dolgu ifadeler, kurumsal ve cevrilmis dil, paragraf ici madde isaretleri, ayni baglacla
acilan paragraflar, uclu siralama tekrari vb.) P0/P1/P2 onem derecesiyle tablolar ve yalnizca
degisen paragraflari duzeltilmis haliyle verir. Yerlesik meslek kaliplarina ("arz ve talep ederiz",
"Yukarida arz ve izah edilen nedenlerle" vb.) ve hukuki icerige dokunmaz.

## Kurulum

Bu depoda acilan oturumlarda `.claude/settings.json` sayesinde kendiliginden onerilir.
Baska bir bilgisayarda Claude Code icinde:

    /plugin marketplace add smailyksel/a3
    /plugin install dilekce-denetim@a3-eklentiler

Guncelleme icin: `/plugin marketplace update a3-eklentiler`
