# BESTPDF: yeni arayüz ve Kırp işlevi

Bu klasör, kullanıcının bilgisayarındaki **BESTPDF** adlı Windows programını yenilemek için hazırlandı. Tasarımı kullanıcı onayladı. İşi, kullanıcının bilgisayarında çalışan bir Claude Code oturumu yapacak; bu belge o oturum içindir.

Bu klasör yalnızca aktarım içindir; web sitesinin parçası değildir, yayına alınmamalıdır.

## Kullanıcı hakkında

- Avukat; teknik terim bilmiyor. Ona kısa, sade Türkçe yaz, teknik soru sorma, kararları ekran görüntüsüyle sor.
- Görsel konularda seçenekleri ekran görüntüsüyle görmek istiyor; koyu ve ciddi renkleri seviyor.
- Bir şeyi silmeden ya da geri dönüşü zor bir iş yapmadan önce ona sor.

## 1. Programı bul

Masaüstünde **BESTPDF** adlı bir kısayol var (yeşil tik görünüyor, masaüstü büyük olasılıkla OneDrive'a bağlı: `%USERPROFILE%\OneDrive\Desktop` ya da `%USERPROFILE%\OneDrive\Masaüstü`, yoksa `%USERPROFILE%\Desktop`).

Kısayolun hedefini oku:

```powershell
$k = Get-ChildItem "$env:USERPROFILE" -Recurse -Depth 3 -Filter "BESTPDF*.lnk" -ErrorAction SilentlyContinue | Select-Object -First 1
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($k.FullName)
$s.TargetPath; $s.Arguments; $s.WorkingDirectory
```

- Hedef `python.exe`/`pythonw.exe` ve bir `.py` dosyasıysa: kaynak kod o `.py` ve klasörüdür.
- Hedef bir `.exe` ise: aynı klasörde ya da üst klasörlerde kaynak kod (`.py`, `package.json`, `.csproj` vb.) ara. Electron ise `resources\app` ya da `resources\app.asar` içine bak.
- **Kaynak kod hiçbir yerde yoksa dur.** Derlenmiş programı geri çözmeye çalışma; kullanıcıya durumu sade bir dille anlat ve ne istediğini sor.

## 2. Önce yedek

Değişikliğe başlamadan programın klasörünü olduğu gibi kopyala: `<klasör>_yedek_<YYYYAAGG>`. Klasörde git varsa ayrıca mevcut durumu kaydet. Kullanıcıya yedeğin yerini söyle.

## 3. Mevcut işlevler (hepsi çalışmaya devam etmeli)

Kullanıcının gönderdiği ekran görüntüsünden:

- **Menüler:** Dosya, Düzen, Araçlar, Dışa aktar / Dönüştür, Görünüm, Yardım
- **Üst çubuk:** Aç, Yazdır, Birleştir, Word'e, UDF'ye; sayfa ileri / geri ve sayfa numarası (`◄ [ ] / 0 ►`); `−` · "Genişliğe sığdır" seçicisi · `+`; sola döndür, sağa döndür; **Ara** kutusu ile sonraki ▼ ve önceki ▲
- **İkinci çubuk:** `Araç:` Seç / kopyala, Metni düzenle, Metin ekle, Redakte; ayrıca Tüm metni kopyala, Geri al, Kaydet

Koddaki menülerin içinde bunlardan başka komutlar da olabilir; hiçbirini kaldırma. Yeni düzende yerini koru, gerekirse "MENÜ" düğmesinin altına taşı.

## 4. Yeni düzen (onaylandı)

Ekran görüntüleri `ekranlar/` klasöründe, çalışan HTML önizleme `onizleme/index.html` içinde (`#ana`, `#belge`, `#donustur`, `#birlestir`, `#kirp` ile ekranlar değişir). Programı bu görüntülere olabildiğince yakın yap.

**Üst çubuk (her ekranda):**
- Solda logo ve **BESTPDF** yazısı.
- Ortada yalnızca üç ana işlev, büyük düğmeler halinde: **DÖNÜŞTÜR ▾** (açılır listede Word'e, UDF'ye ve Dışa aktar / Dönüştür menüsündeki diğer biçimler), **BİRLEŞTİR**, **KIRP**. Seçili olan pembe degrade dolgulu.
- Sağda **MENÜ** düğmesi: altı menü (Dosya, Düzen, Araçlar, Dışa aktar / Dönüştür, Görünüm, Yardım) bunun içinde.
- Bu beş yazı **büyük harfle**, tam olarak şöyle: `BESTPDF`, `DÖNÜŞTÜR`, `BİRLEŞTİR`, `KIRP`, `MENÜ` (Türkçe büyük İ ile).

**Açılış ekranı (belge açık değilken), `ekranlar/ana.png`:**
- Tanıtım yazısı, slogan, "yeni" rozeti yok. Kullanıcı bunları açıkça istemedi.
- Üst çubuğun altında işlev kutuları: geniş **PDF Aç** kutusu (sürükle-bırak da olur), **Yazdır**, **Ara**, **Seç / kopyala**, **Metni düzenle**, **Metin ekle**, **Redakte**.

**Belge açıkken, `ekranlar/belge.png`:**
- Üst çubuğun altında iki sıra işlev kutusu:
  - **DOSYA:** Aç, Yazdır, Kaydet · **SAYFA:** ◄ sayfa no / toplam ►, sola döndür, sağa döndür · **GÖRÜNÜM:** −, "Genişliğe sığdır", + · **ARA:** arama kutusu, bulunan sayısı, ▼ ▲
  - **ARAÇ:** Seç / kopyala, Metni düzenle, Metin ekle, Redakte (seçili araç altın renkle vurgulanır) · **METİN:** Tüm metni kopyala, Geri al
- Altta belge görüntüleme alanı.

**Dönüştür, `ekranlar/donustur.png`:** DÖNÜŞTÜR'e basınca açılır liste: Word'e (.docx), UDF'ye (.udf) ve programın desteklediği diğer biçimler. Mevcut dönüştürme kodunu kullan.

**Birleştir, `ekranlar/birlestir.png`:** Solda sırayla birleşecek PDF listesi (sıra numarası, yukarı / aşağı taşıma, listeden çıkarma, "PDF ekle"); sağda birleşik dosyanın adı, sonuç kartı (sayfa sayısı ve boyut, "Bestpdf'te aç", "Farklı kaydet") ve altta "N PDF'yi birleştir" düğmesi. Mevcut birleştirme kodunu kullan.

## 5. Yeni işlev: KIRP, `ekranlar/kirp.png`

PDF ve fotoğraf (JPEG, PNG) aynı ekranda, ayrım yapmadan kırpılır.

- Solda sayfa küçük resimleri; ortada sayfa, üzerinde sarı kırpma çerçevesi (8 tutamak, dışı karartılmış, 3×3 kılavuz çizgileri); `−` `+` yakınlaştırma.
- Sağda: **Uygula:** "Bu sayfa" / "Tüm sayfalar" · **Üst, Alt, Sol, Sağ** kenar ölçüleri mm olarak (elle de yazılabilir, çerçeveyle eşzamanlı) · **Oran:** Serbest, A4, Kare, 4:3 · **Kenarları otomatik bul** (taranmış sayfadaki boş ve gölgeli kenarları bulup çerçeveyi oraya oturtur) · **Kırp ve Kaydet**.
- Asıl dosya değişmez; kırpılmış kopya `<ad>-kirpilmis.pdf` / `.jpg` olarak kaydedilir, kayıt yeri sorulur.
- PDF'de kırpma sayfanın görünen alanını (CropBox) daraltır; kesilen kısım dosyada gizli olarak kalır. Bu yüzden ayara küçük bir onay kutusu ekle: **"Kesilen kısmı dosyadan tamamen sil"**. İşaretlenirse kırpılan sayfa yüksek çözünürlüklü (en az 200 dpi) resme çevrilerek kaydedilir; o sayfadaki yazı seçilemez hale gelir, bunu kutunun altında bir satırla söyle. Varsayılan: işaretsiz.
- Fotoğrafta kırpma doğrudan görüntüyü keser.

## 6. Renkler ve görünüm

| Ne | Değer |
|---|---|
| Zemin | `#07041b` → `#100733` → `#0e0f3d` → `#0b174a` (135° degrade); sağ üstte hafif mürdüm parıltı `rgba(140,36,112,0.2)` |
| Kutular (cam) | `rgba(255,255,255,0.085)` → `rgba(255,255,255,0.025)` degrade, kenar `rgba(255,255,255,0.11)`, köşe yarıçapı 16-18 px, hafif gölge |
| Ana düğme / seçili işlev | pembe degrade `#e23f78` → `#c2356a`, yazı beyaz |
| Vurgu (seçili araç, kırpma çerçevesi) | altın `#f2c75c` |
| Yazı | `#f4f2ff`; ikincil `rgba(220,216,245,0.72)`; soluk `rgba(220,216,245,0.46)` |
| Biçim etiketleri | Word `#6f9bff`, PDF `#ff7a7a`, UDF `#f2c75c`, Resim `#ffa860` |
| Yazı tipi | Önizlemede Hanken Grotesk (OFL, `onizleme/` içinde); Windows'ta Segoe UI da olur |

Kullanılan arayüz kitaplığı degrade ya da yarı saydamlığı desteklemiyorsa (örneğin Tkinter), aynı tonlarda düz renklerle yaklaş. Öncelik sırası: **işlevler ve düzen > renkler > efektler**. Kullanıcıya sormadan arayüz kitaplığını değiştirme; değişmesi gerekiyorsa nedenini sade bir dille anlat ve sor.

## 7. Simge

Kullanıcı simgeyi **en sonda kendisi halledecek**. Programın `.exe` simgesine, pencere ve görev çubuğu simgesine ve masaüstü kısayoluna dokunma. Seçtiği simge `simge/BESTPDF.ico` (sol üstteki logo için `simge/BESTPDF-256.png`); uygulama içindeki logo önizlemedeki gibi bu görsel olabilir.

## 8. Bitirirken

- Programı aç, örnek bir PDF ve bir JPEG ile her işlevi tek tek dene: açma, yazdırma penceresi, sayfa gezinme, yakınlaştırma, döndürme, arama, dört araç, tüm metni kopyalama, geri alma, kaydetme, dönüştürme, birleştirme, kırpma (PDF'de bu sayfa ve tüm sayfalar, fotoğrafta, "tamamen sil" açık ve kapalı). Asıl dosyanın değişmediğini doğrula.
- Kullanıcıya yeni programın ekran görüntülerini göster; masaüstündeki kısayolla açıldığını söyle; yedeğin yerini hatırlat.
