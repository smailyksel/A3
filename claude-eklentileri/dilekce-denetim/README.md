# dilekce-denetim

Claude bir dosyaya yazmadan ya da disariya arama gondermeden once calisan denetim.
Kurala uymayan islem durdurulur; mesaj Claude'a gider, Claude metni duzeltip yeniden yazar.

**Yazilan metinler** (.txt, .md, .udf gibi metin dosyalari; program ve web dosyalari haric):
sapkali "a" harfi, `KALIPLAR` listesindeki ifadeler.

**Disari giden aramalar** (Yargi PRO araclari, web aramasi, web sayfasi okuma):
T.C. kimlik numarasi (dogrulama algoritmasiyla), cep telefonu, IBAN.

Kisi adlarini yakalamaz. Liste `hooks/denetle.py` icindeki `KALIPLAR` ile degistirilir.

## Kurulum

Bu depoda acilan oturumlarda `.claude/settings.json` sayesinde kendiliginden onerilir.
Baska bir bilgisayarda Claude Code icinde:

    /plugin marketplace add smailyksel/a3
    /plugin install dilekce-denetim@a3-eklentiler
