/* Belge Dönüştür: dönüştürme, birleştirme ve imza basma işlemleri.

   Bütün işlemler tarayıcının içinde yapılır; dosyalar cihazdan çıkmaz.
   "dosya" her yerde { ad, veri (Uint8Array), tur } biçimindedir. */

(function (K) {
  'use strict';
  const BD = K.BD;

  // Hangi türden hangi biçimlere geçilebildiği.
  const HEPSI = ['pdf', 'docx', 'udf', 'jpg', 'tiff', 'png'];
  BD.HEDEFLER = { txt: HEPSI, resim: HEPSI };
  for (const t of ['docx', 'udf', 'pdf', 'tiff']) BD.HEDEFLER[t] = HEPSI.filter(h => h !== t);
  BD.HEDEFLER.demet = HEPSI;   // demet: bir belgenin sayfalarından oluşan resim takımı
  BD.HEDEF_ADI = { pdf: 'PDF', docx: 'DOCX', udf: 'UDF', jpg: 'JPEG', png: 'PNG', tiff: 'TIFF' };

  BD.dosyaHazirla = async function (dosya) {
    const veri = await BD.oku(dosya);
    const tur = await BD.turBul(veri, dosya.name);
    return { ad: dosya.name || 'belge', veri, tur, boyut: veri.length };
  };

  // Tek resimden, resmi sayfaya sığdıran bir belge modeli kurar.
  async function resimModeli(bayt, hedef) {
    const r = await BD.resimHazirla(bayt, { sinir: 2400, tip: 'jpeg', kalite: 0.88 });
    const belge = BD.yeniBelge(), s = belge.sayfa;
    if (hedef !== 'udf' && r.pxEn > r.pxBoy * 1.15) { s.en = BD.A4.boy; s.boy = BD.A4.en; }
    s.sol = s.sag = s.ust = s.alt = 28.35;
    const icEn = s.en - s.sol - s.sag, icBoy = s.boy - s.ust - s.alt - 24;
    const oran = Math.min(icEn / r.pxEn, icBoy / r.pxBoy);
    belge.bloklar = [BD.paragraf([{ resim: r, en: r.pxEn * oran, boy: r.pxBoy * oran }], { hiza: 'orta' })];
    return belge;
  }

  // Her türü PDF'e getirir (birleştirme ve imzalama bunu kullanır).
  BD.pdfeCevir = async function (dosya) {
    if (dosya.tur === 'pdf') return dosya.veri;
    if (dosya.tur === 'resim') return BD.resimlerdenPdf([await BD.resimHazirla(dosya.veri, { sinir: 2400, tip: 'jpeg', kalite: 0.88 })]);
    if (dosya.tur === 'docx') return BD.pdfYaz(await BD.docxOku(dosya.veri), { baslik: BD.adDegistir(dosya.ad, '') });
    if (dosya.tur === 'udf') return BD.pdfYaz(await BD.udfOku(dosya.veri), { baslik: BD.adDegistir(dosya.ad, '') });
    if (dosya.tur === 'txt') return BD.pdfYaz(BD.metinOku(dosya.veri), { baslik: BD.adDegistir(dosya.ad, '') });
    if (dosya.tur === 'tiff') {
      const PDFLib = await BD.pdfLib(), doc = await PDFLib.PDFDocument.create(), k = await BD.kaynakAc(dosya);
      doc.setProducer('Belge Dönüştür');
      try {
        for (let no = 1; no <= k.adet; no++) {
          const t = await k.ciz(no, 2600);
          await BD.resimSayfasiEkle(doc, { veri: await BD.tuvalBayt(t, 'image/jpeg', 0.85), tip: 'jpeg' });
          BD.birak(t);
        }
      } finally { await k.kapat(); }
      return doc.save();
    }
    throw new BD.Hata('Bu dosya türü desteklenmiyor.');
  };

  // Belgenin her sayfasını ayrı resim yapar.
  async function sayfaResimleri(dosya, hedef, ilerleme) {
    const k = await BD.kaynakAc(dosya), cik = [], kok = BD.adDegistir(dosya.ad, '');
    try {
      for (let no = 1; no <= k.adet; no++) {
        if (ilerleme) ilerleme(no, k.adet);
        const t = await k.ciz(no, hedef === 'tiff' ? 2340 : 2600);
        cik.push({ ad: kok + (k.adet > 1 ? '-' + String(no).padStart(String(k.adet).length, '0') : '') + BD.UZANTI[hedef], en: t.width, boy: t.height, dpi: Math.max(t.width, t.height) / 11.69,
          veri: await BD.tuvalBayt(t, hedef === 'png' ? 'image/png' : 'image/jpeg', hedef === 'tiff' ? 0.85 : 0.9) });
        BD.birak(t);
      }
    } finally { await k.kapat(); }
    return cik;
  }

  // secenek.pdfMod: PDF'den Word ya da UDF'ye geçerken 'metin' ya da 'goruntu'.
  BD.cevir = async function (dosya, hedef, secenek, ilerleme) {
    const sec = secenek || {};
    if (!BD.HEDEFLER[dosya.tur] || !BD.HEDEFLER[dosya.tur].includes(hedef)) throw new BD.Hata('Bu dönüştürme yapılamıyor.');
    let veri, bilgi = '';
    if (hedef === 'tiff') veri = BD.tiffYaz(await sayfaResimleri(dosya, hedef, ilerleme));
    else if ((hedef === 'jpg' || hedef === 'png') && dosya.tur !== 'resim') {
      const r = await sayfaResimleri(dosya, hedef, ilerleme);
      if (r.length > 1) return { dosyalar: r.map(x => ({ ad: x.ad, veri: x.veri, tip: BD.MIME[hedef] })), tip: BD.MIME[hedef], bilgi: '' };
      veri = r[0].veri;
    } else if (hedef === 'jpg' || hedef === 'png') {
      veri = (await BD.resimHazirla(dosya.veri, { sinir: 4000, tip: hedef === 'png' ? 'png' : 'jpeg', kalite: 0.92 })).veri;
    } else if (hedef === 'pdf') {
      veri = await BD.pdfeCevir(dosya);
    } else {
      let belge;
      if (dosya.tur === 'resim') belge = await resimModeli(dosya.veri, hedef);
      else if (dosya.tur === 'pdf') {
        belge = await BD.pdfOku(dosya.veri, { mod: sec.pdfMod === 'goruntu' ? 'goruntu' : 'metin', sinir: hedef === 'udf' ? 1100 : 1700 }, ilerleme);
        if (sec.pdfMod !== 'goruntu') {
          if (belge.taranmis) bilgi = 'Bu PDF taranmış görüntüden oluşuyor; sayfalar resim olarak aktarıldı, metin düzenlenemez.';
          else if (belge.goruntuSayfa) bilgi = belge.goruntuSayfa + ' sayfa taranmış olduğu için resim olarak aktarıldı.';
        }
      } else if (dosya.tur === 'tiff') belge = await BD.pdfOku(await BD.pdfeCevir(dosya), { mod: 'goruntu', sinir: hedef === 'udf' ? 1100 : 1700 }, ilerleme);
      else if (dosya.tur === 'txt') belge = BD.metinOku(dosya.veri);
      else belge = dosya.tur === 'docx' ? await BD.docxOku(dosya.veri) : await BD.udfOku(dosya.veri);
      if (hedef === 'udf') { await BD.resimleriHazirla(belge); await BD.udfResimleriKucult(belge); veri = await BD.udfYaz(belge); }
      else veri = await BD.docxYaz(belge);
    }
    return { ad: BD.adDegistir(dosya.ad, BD.UZANTI[hedef]), veri, tip: BD.MIME[hedef], bilgi };
  };

  // Dosyaları verilen sırayla tek PDF'te toplar.
  BD.birlestir = async function (dosyalar, ilerleme) {
    const PDFLib = await BD.pdfLib();
    const hedef = await PDFLib.PDFDocument.create();
    hedef.setProducer('Belge Dönüştür');
    for (let i = 0; i < dosyalar.length; i++) {
      const d = dosyalar[i];
      if (ilerleme) ilerleme(i + 1, dosyalar.length, d.ad);
      if (d.tur === 'resim') {
        await BD.resimSayfasiEkle(hedef, await BD.resimHazirla(d.veri, { sinir: 2400, tip: 'jpeg', kalite: 0.88 }));
        continue;
      }
      const bayt = await BD.pdfeCevir(d);
      let kaynak;
      try { kaynak = await PDFLib.PDFDocument.load(bayt, { ignoreEncryption: true }); }
      catch (e) { throw new BD.Hata('“' + d.ad + '” açılamadı; dosya bozuk olabilir.'); }
      if (kaynak.isEncrypted) throw new BD.Hata('“' + d.ad + '” şifreli olduğu için birleştirilemedi.');
      const sayfalar = await hedef.copyPages(kaynak, kaynak.getPageIndices());
      sayfalar.forEach(s => hedef.addPage(s));
    }
    return { veri: await hedef.save(), sayfa: hedef.getPageCount() };
  };

  // PNG'yi sayfaya basar. x, y, en: sayfanın görünen halinin oranları; sol üstten.
  BD.pngBas = function (PDFLib, sayfa, g, x, y, en) {
    const kutu = sayfa.getCropBox();
    const aci = ((sayfa.getRotation().angle % 360) + 360) % 360;
    const W = kutu.width, H = kutu.height;
    const yan = aci === 90 || aci === 270;
    const gEn = yan ? H : W, gBoy = yan ? W : H;
    // Yükseklik görüntünün kendi oranından hesaplanır; sayfa biçimi ne olursa olsun bozulmaz.
    // (u, v): görüntünün sol alt köşesi, sayfanın ekranda görünen halinde.
    const w = en * gEn, h = w * g.height / g.width;
    const u = x * gEn, v = y * gBoy + h;
    let px, py;
    if (aci === 90) { px = v; py = u; }
    else if (aci === 180) { px = W - u; py = v; }
    else if (aci === 270) { px = W - v; py = H - u; }
    else { px = u; py = H - v; }
    sayfa.drawImage(g, { x: kutu.x + px, y: kutu.y + py, width: w, height: h, rotate: PDFLib.degrees(aci) });
  };
})(typeof self !== 'undefined' ? self : this);
