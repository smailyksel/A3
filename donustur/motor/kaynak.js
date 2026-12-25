/* Belge Dönüştür: sayfa kaynağı, TIFF ve düz metin.

   Kırpma, düzenleme, görüntüleme ve resme dönüştürme, belgenin türüne
   bakmadan "sayfa kaynağı" üzerinden çalışır:
     { adet, boyut(no) → {en, boy}, ciz(no, sinir) → tuval, metinli(no), kapat() }
   Sayfa numaraları 1'den başlar. Word, UDF ve düz metin önce PDF'e çevrilir. */

(function (K) {
  'use strict';
  const BD = K.BD;

  BD.tuval = (en, boy, zemin) => {
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(en)); t.height = Math.max(1, Math.round(boy));
    if (zemin) { const c = t.getContext('2d'); c.fillStyle = zemin; c.fillRect(0, 0, t.width, t.height); }
    return t;
  };
  BD.birak = t => { if (!t) return; if (t.close) t.close(); else t.width = t.height = 0; };
  // Küçültme oranı. iPhone yaklaşık 16 milyon pikselden büyük tuvali çizmez; alan da sınırlanır.
  BD.oranla = (en, boy, sinir) => Math.min(1, (sinir || 1e9) / Math.max(en, boy), Math.sqrt(16e6 / (en * boy)));

  // Tuvali saat yönünde k × 90 derece döndürür.
  BD.dondur = (t, k) => {
    k = ((k % 4) + 4) % 4;
    if (!k) return t;
    const y = BD.tuval(k % 2 ? t.height : t.width, k % 2 ? t.width : t.height);
    const c = y.getContext('2d');
    c.translate(y.width / 2, y.height / 2); c.rotate(k * Math.PI / 2);
    c.drawImage(t, -t.width / 2, -t.height / 2);
    BD.birak(t);
    return y;
  };

  /* ---------- TIFF okuma ---------- */

  BD.utif = () => BD.zip().then(f => {
    // TIFF kitaplığı sıkıştırma için pako bekler; aynı işi eldeki fflate görür.
    if (!K.pako) K.pako = { inflateRaw: b => f.inflateSync(b), inflate: b => f.unzlibSync(b) };
    return BD.betik('vendor/utif.js');
  }).then(() => K.UTIF);

  async function tiffKaynagi(bayt) {
    const U = await BD.utif();
    const tampon = bayt.buffer.slice(bayt.byteOffset, bayt.byteOffset + bayt.byteLength);
    let ifd;
    try { ifd = U.decode(tampon).filter(i => i.t256 && i.t257 && i.t256[0] > 0 && i.t257[0] > 0); }
    catch (e) { ifd = []; }
    // Küçük önizleme kayıtları (254 = 1) sayfa sayılmaz.
    const asil = ifd.filter(i => !(i.t254 && (i.t254[0] & 1)));
    if (asil.length) ifd = asil;
    if (!ifd.length) throw new BD.Hata('TIFF açılamadı; dosya bozuk olabilir.');
    const sayi = v => { const x = v && v[0]; return Array.isArray(x) ? x[0] / (x[1] || 1) : +x || 0; };
    const olcu = i => {
      let en = i.t256[0], boy = i.t257[0];
      // Faks gibi yatay ve dikey çözünürlüğü farklı sayfalar gerçek oranına getirilir.
      const rx = sayi(i.t282), ry = sayi(i.t283);
      if (rx > 0 && ry > 0 && Math.abs(rx / ry - 1) > 0.05) { if (rx > ry) boy = Math.round(boy * rx / ry); else en = Math.round(en * ry / rx); }
      const yon = (i.t274 && i.t274[0]) || 1;
      return { en, boy, tur: yon === 6 ? 1 : yon === 3 ? 2 : yon === 8 ? 3 : 0 };
    };
    return {
      adet: ifd.length,
      boyut: async no => { const o = olcu(ifd[no - 1]); return o.tur % 2 ? { en: o.boy, boy: o.en } : { en: o.en, boy: o.boy }; },
      metinli: async () => false,
      ciz: async (no, sinir) => {
        const i = ifd[no - 1], o = olcu(i);
        let ham;
        try {
          U.decodeImage(tampon, i, ifd);
          const rgba = U.toRGBA8(i);
          ham = await createImageBitmap(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, i.width * i.height * 4), i.width, i.height));
        } catch (e) { throw new BD.Hata('TIFF’in ' + no + '. sayfası açılamadı; sıkıştırma biçimi desteklenmiyor olabilir.'); }
        finally { delete i.data; }
        const oran = BD.oranla(o.en, o.boy, sinir);
        const t = BD.tuval(o.en * oran, o.boy * oran, '#fff');
        const c = t.getContext('2d'); c.imageSmoothingQuality = 'high';
        c.drawImage(ham, 0, 0, t.width, t.height);
        BD.birak(ham);
        return BD.dondur(t, o.tur);
      },
      kapat: async () => { ifd = []; },
    };
  }

  /* ---------- TIFF yazma ---------- */

  // sayfalar: [{ veri (JPEG), en, boy, dpi }]. Her sayfa JPEG sıkıştırmalı bir TIFF sayfası olur.
  BD.tiffYaz = function (sayfalar) {
    const ornekleme = b => {
      for (let i = 2; i < b.length - 12;) {
        if (b[i] !== 0xFF) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xC0 && m <= 0xC2) return { n: b[i + 9], h: b[i + 11] >> 4, v: b[i + 11] & 15 };
        i += 2 + (b[i + 2] << 8 | b[i + 3]);
      }
      return { n: 3, h: 2, v: 2 };
    };
    const cift = n => n + (n & 1);
    const kayitlar = sayfalar.map((s, i) => {
      const o = ornekleme(s.veri), dpi = Math.max(1, Math.round(s.dpi || 200)), gri = o.n === 1;
      const e = [
        [254, 4, [2]], [256, 4, [s.en]], [257, 4, [s.boy]], [258, 3, gri ? [8] : [8, 8, 8]], [259, 3, [7]], [262, 3, [gri ? 1 : 6]],
        [273, 4, [0]], [274, 3, [1]], [277, 3, [gri ? 1 : 3]], [278, 4, [s.boy]], [279, 4, [s.veri.length]],
        [282, 5, [dpi, 1]], [283, 5, [dpi, 1]], [284, 3, [1]], [296, 3, [2]], [297, 3, [i, sayfalar.length]],
      ];
      if (!gri) e.push([530, 3, [o.h, o.v]], [532, 5, [0, 1, 255, 1, 128, 1, 255, 1, 128, 1, 255, 1]]);
      return { s, e };
    });
    const tb = { 3: 2, 4: 4, 5: 4 };
    let toplam = 8;
    for (const k of kayitlar) {
      k.ifd = toplam; toplam += 2 + k.e.length * 12 + 4;
      for (const x of k.e) { const n = x[2].length * tb[x[1]]; if (n > 4) { x.yer = toplam; toplam += cift(n); } }
      k.veri = toplam; toplam = cift(toplam + k.s.veri.length);
    }
    const cikis = new Uint8Array(toplam), d = new DataView(cikis.buffer);
    cikis.set([0x49, 0x49, 42, 0]); d.setUint32(4, kayitlar[0].ifd, true);
    kayitlar.forEach((k, i) => {
      let p = k.ifd;
      d.setUint16(p, k.e.length, true); p += 2;
      for (const x of k.e) {
        const [no, tip, v] = x, deger = no === 273 ? [k.veri] : v;
        d.setUint16(p, no, true); d.setUint16(p + 2, tip, true); d.setUint32(p + 4, tip === 5 ? v.length / 2 : v.length, true);
        let q = p + 8;
        if (x.yer) { d.setUint32(q, x.yer, true); q = x.yer; }
        for (const y of deger) { if (tip === 3) d.setUint16(q, y, true); else d.setUint32(q, y, true); q += tb[tip]; }
        p += 12;
      }
      d.setUint32(p, i + 1 < kayitlar.length ? kayitlar[i + 1].ifd : 0, true);
      cikis.set(k.s.veri, k.veri);
    });
    return cikis;
  };

  /* ---------- Düz metin ---------- */

  BD.metinOku = bayt => {
    let m;
    try { m = new TextDecoder('utf-8', { fatal: true }).decode(bayt); }
    catch (e) { m = new TextDecoder('windows-1254').decode(bayt); }
    const belge = BD.yeniBelge();
    belge.bloklar = BD.xmlTemiz(m).replace(/^\uFEFF/, '').split(/\r\n?|\n/).map(s => BD.paragraf(s ? [{ m: s, boyut: 12 }] : []));
    return belge;
  };

  /* ---------- Sayfa kaynağı ---------- */

  async function pdfKaynagi(bayt) {
    const pdf = await BD.pdfAc(bayt);
    return {
      adet: pdf.numPages, pdf, pdfBayt: bayt,
      boyut: async no => { const g = (await pdf.getPage(no)).getViewport({ scale: 1 }); return { en: g.width, boy: g.height }; },
      metinli: async no => { const m = await (await pdf.getPage(no)).getTextContent(); return m.items.some(o => o.str && o.str.trim()); },
      ciz: async (no, sinir) => { const s = await pdf.getPage(no); const t = await BD.pdfSayfaCiz(s, sinir || 2400); s.cleanup(); return t; },
      kapat: async () => { try { await pdf.destroy(); } catch (e) { /* önemsiz */ } },
    };
  }

  async function resimKaynagi(bayt) {
    const { kaynak, en, boy } = await BD.resimCoz(bayt);
    return {
      adet: 1,
      boyut: async () => ({ en, boy }),
      metinli: async () => false,
      ciz: async (no, sinir) => {
        const oran = BD.oranla(en, boy, sinir);
        const t = BD.tuval(en * oran, boy * oran, '#fff');
        const c = t.getContext('2d'); c.imageSmoothingQuality = 'high';
        c.drawImage(kaynak, 0, 0, t.width, t.height);
        return t;
      },
      kapat: async () => { if (kaynak.close) kaynak.close(); },
    };
  }

  BD.kaynakAc = async dosya => {
    if (dosya.tur === 'resim') return resimKaynagi(dosya.veri);
    if (dosya.tur === 'tiff') return tiffKaynagi(dosya.veri);
    return pdfKaynagi(await BD.pdfeCevir(dosya));
  };

  // Resim ve TIFF sayfalarını, kenar boşluğu eklemeden kendi ölçüsünde PDF sayfası yapar (düzenleme için).
  BD.tamSayfaPdf = async (dosya, ilerleme) => {
    if (dosya.tur !== 'resim' && dosya.tur !== 'tiff') return BD.pdfeCevir(dosya);
    const PDFLib = await BD.pdfLib(), doc = await PDFLib.PDFDocument.create(), k = await BD.kaynakAc(dosya);
    try {
      for (let no = 1; no <= k.adet; no++) {
        if (ilerleme) ilerleme(no, k.adet);
        const t = await k.ciz(no, 4000), en = t.width * 0.36, boy = t.height * 0.36;
        const g = await doc.embedJpg(await BD.tuvalBayt(t, 'image/jpeg', 0.93));
        BD.birak(t);
        doc.addPage([en, boy]).drawImage(g, { x: 0, y: 0, width: en, height: boy });
      }
    } finally { await k.kapat(); }
    return doc.save();
  };

  // Elektronik imza taşıyan belgeyi tanır (değiştirilince imza geçersiz olur).
  BD.imzaliMi = async dosya => {
    const b = dosya.veri;
    if (dosya.tur === 'pdf') {
      const ara = [47, 66, 121, 116, 101, 82, 97, 110, 103, 101];   // /ByteRange
      for (let i = b.indexOf(47); i >= 0; i = b.indexOf(47, i + 1)) {
        let j = 1; while (j < ara.length && b[i + j] === ara[j]) j++;
        if (j === ara.length) return true;
      }
      return false;
    }
    if (dosya.tur === 'udf') {
      const f = await BD.zip(); let var_ = false;
      try { f.unzipSync(b, { filter: x => { if (/\.sgn$/i.test(x.name)) var_ = true; return false; } }); } catch (e) { /* önemsiz */ }
      return var_;
    }
    return false;
  };
})(typeof self !== 'undefined' ? self : this);
