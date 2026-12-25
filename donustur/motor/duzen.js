/* Belge Dönüştür: sayfa düzenlemelerini belgeye işler.

   sayfalar: her sayfa için { don (0-3), sil, kaplama: {png, x, y, en}, karala: [[x, y, en, boy]] }.
   Oranlar sayfanın ekranda görünen (döndürülmüş) halinedir.
   Karalanan sayfa, altındaki yazı dosyada kalmasın diye görüntüye çevrilir ve
   yeni bir belgeye konur; eski sayfanın içeriği dosyaya hiç girmez. */

(function (K) {
  'use strict';
  const BD = K.BD;

  BD.duzenUygula = async function (bayt, sayfalar, ilerleme) {
    const L = await BD.pdfLib(), asil = await BD.pdfDuzenle(bayt);
    const yeni = sayfalar.some(s => s.sil || s.karala.length);
    const bas = async (doc, sayfa, k) => BD.pngBas(L, sayfa, await doc.embedPng(k.png), k.x, k.y, k.en);
    if (!yeni) {
      for (let i = 0; i < sayfalar.length; i++) {
        const s = sayfalar[i], p = asil.getPage(i);
        if (s.don) p.setRotation(L.degrees((p.getRotation().angle + s.don * 90) % 360));
        if (s.kaplama) await bas(asil, p, s.kaplama);
      }
      return asil.save({ updateFieldAppearances: false });
    }
    const doc = await L.PDFDocument.create();
    const kopya = sayfalar.map((s, i) => i).filter(i => !sayfalar[i].sil && !sayfalar[i].karala.length);
    const kop = new Map((await doc.copyPages(asil, kopya)).map((p, j) => [kopya[j], p]));
    let pdf = null;
    try {
      for (let i = 0; i < sayfalar.length; i++) {
        const s = sayfalar[i];
        if (s.sil) continue;
        if (ilerleme) ilerleme(i + 1, sayfalar.length);
        if (kop.has(i)) {
          const p = doc.addPage(kop.get(i));
          if (s.don) p.setRotation(L.degrees((p.getRotation().angle + s.don * 90) % 360));
          if (s.kaplama) await bas(doc, p, s.kaplama);
          continue;
        }
        if (!pdf) pdf = await BD.pdfAc(bayt);
        const sayfa = await pdf.getPage(i + 1), g = sayfa.getViewport({ scale: 1 });
        const t = BD.dondur(await BD.pdfSayfaCiz(sayfa, 2600), s.don), c = t.getContext('2d');
        if (s.kaplama) {
          const bm = await createImageBitmap(new Blob([s.kaplama.png], { type: 'image/png' })), w = s.kaplama.en * t.width;
          c.drawImage(bm, s.kaplama.x * t.width, s.kaplama.y * t.height, w, w * bm.height / bm.width); bm.close();
        }
        c.fillStyle = '#000';
        for (const [x, y, w, h] of s.karala) c.fillRect(Math.floor(x * t.width), Math.floor(y * t.height), Math.ceil(w * t.width) + 1, Math.ceil(h * t.height) + 1);
        const r = await doc.embedJpg(await BD.tuvalBayt(t, 'image/jpeg', 0.86)); BD.birak(t);
        const en = s.don % 2 ? g.height : g.width, boy = s.don % 2 ? g.width : g.height;
        doc.addPage([en, boy]).drawImage(r, { x: 0, y: 0, width: en, height: boy });
      }
    } finally { if (pdf) { try { await pdf.destroy(); } catch (e) { /* önemsiz */ } } }
    return doc.save();
  };
})(typeof self !== 'undefined' ? self : this);
