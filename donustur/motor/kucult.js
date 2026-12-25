/* Belge Dönüştür: dosya boyutunu küçültme.

   PDF'lerde yer kaplayan şey hemen her zaman içindeki resimlerdir. Resimler
   hedef boyuta sığan en yüksek kaliteyle yeniden sıkıştırılır; yazılar yazı
   olarak kalır. Bu yetmezse, kullanıcı isterse, sayfalar görüntüye çevrilir. */

(function (K) {
  'use strict';
  const BD = K.BD;

  // [A4 sayfada nokta/inç, JPEG kalitesi]: iyiden düşüğe.
  const BASAMAK = [[300, 0.85], [250, 0.8], [220, 0.75], [200, 0.68], [175, 0.62], [150, 0.56], [135, 0.5], [120, 0.44], [105, 0.38], [92, 0.33], [80, 0.28], [70, 0.24]];
  const kenar = dpi => Math.round(dpi * 11.69);

  BD.pdfDuzenle = async bayt => {
    const L = await BD.pdfLib();
    let doc;
    try { doc = await L.PDFDocument.load(bayt, { ignoreEncryption: true, updateMetadata: false }); }
    catch (e) { throw new BD.Hata('PDF açılamadı; dosya bozuk olabilir.'); }
    if (doc.isEncrypted) throw new BD.Hata('Bu PDF şifreli; şifresi kaldırılmadan değiştirilemez.');
    return doc;
  };

  // Belgede artık kullanılmayan nesneleri atar.
  BD.pdfAyikla = (L, doc) => {
    const c = doc.context, gor = new Set(), sira = [c.trailerInfo.Root, c.trailerInfo.Info].filter(Boolean);
    while (sira.length) {
      const o = sira.pop();
      if (o instanceof L.PDFRef) { if (gor.has(o)) continue; gor.add(o); const x = c.lookup(o); if (x) sira.push(x); }
      else if (o instanceof L.PDFDict) for (const [, x] of o.entries()) sira.push(x);
      else if (o instanceof L.PDFArray) for (let i = 0; i < o.size(); i++) sira.push(o.get(i));
      else if (o && o.dict instanceof L.PDFDict) sira.push(o.dict);
    }
    for (const [r] of c.enumerateIndirectObjects()) if (!gor.has(r)) c.delete(r);
  };

  const jpegBilesen = b => {
    for (let i = 2; i < b.length - 10;) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return b[i + 9];
      if (m === 0xFF || (m >= 0xD0 && m <= 0xD9) || m === 1) { i += m === 0xFF ? 1 : 2; continue; }
      i += 2 + (b[i + 2] << 8 | b[i + 3]);
    }
    return 0;
  };

  // PNG satır tahmini (Predictor 10-15) ve TIFF tahmini (2) çözülür.
  function tahminCoz(v, tahmin, renk, sutun) {
    const sat = renk * sutun;
    if (tahmin === 2) { for (let p = 0; p + sat <= v.length; p += sat) for (let i = renk; i < sat; i++) v[p + i] = (v[p + i] + v[p + i - renk]) & 255; return v; }
    const n = Math.floor(v.length / (sat + 1)), c = new Uint8Array(n * sat);
    for (let y = 0; y < n; y++) {
      const t = v[y * (sat + 1)], g = y * (sat + 1) + 1, o = y * sat;
      for (let x = 0; x < sat; x++) {
        const a = x >= renk ? c[o + x - renk] : 0, b = y ? c[o + x - sat] : 0, d = x >= renk && y ? c[o + x - sat - renk] : 0;
        let k = 0;
        if (t === 1) k = a; else if (t === 2) k = b; else if (t === 3) k = (a + b) >> 1;
        else if (t === 4) { const p = a + b - d, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - d); k = pa <= pb && pa <= pc ? a : pb <= pc ? b : d; }
        c[o + x] = (v[g + x] + k) & 255;
      }
    }
    return c;
  }

  // Verinin üstüne sarılmış ek kodlamalar (ASCII85, ASCIIHex, Flate) sırayla açılır.
  const SARMAL = {
    '/FlateDecode': b => K.fflate.unzlibSync(b),
    '/ASCIIHexDecode': b => {
      const c = []; let y = -1;
      for (const x of b) { if (x === 62) break; const n = x >= 48 && x <= 57 ? x - 48 : x >= 65 && x <= 70 ? x - 55 : x >= 97 && x <= 102 ? x - 87 : -1; if (n < 0) continue; if (y < 0) y = n; else { c.push(y << 4 | n); y = -1; } }
      if (y >= 0) c.push(y << 4);
      return Uint8Array.from(c);
    },
    '/ASCII85Decode': b => {
      const c = new Uint8Array(b.length + b.reduce((s, x) => s + (x === 122 ? 4 : 0), 0) + 8), g = [0, 0, 0, 0, 0];
      let n = 0, k = 0;
      const yaz = adet => { const v = (((g[0] * 85 + g[1]) * 85 + g[2]) * 85 + g[3]) * 85 + g[4]; const d = [v / 16777216 & 255, v / 65536 & 255, v / 256 & 255, v & 255]; for (let i = 0; i < adet; i++) c[n++] = d[i]; };
      for (let i = 0; i < b.length; i++) {
        const x = b[i];
        if (x === 126) break;
        if (x === 122 && !k) { n += 4; continue; }
        if (x < 33 || x > 117) continue;
        g[k++] = x - 33;
        if (k === 5) { yaz(4); k = 0; }
      }
      if (k > 1) { const adet = k - 1; while (k < 5) g[k++] = 84; yaz(adet); }
      return c.slice(0, n);
    },
  };

  // PDF içindeki küçültülebilir resimler: [{ ref, eski (bayt), coz() → tuval ya da ImageBitmap, smask }]
  function resimleriTopla(L, doc) {
    const c = doc.context, ad = s => L.PDFName.of(s), liste = [], maske = new Set();
    const oku = x => (x instanceof L.PDFRef ? c.lookup(x) : x);
    const metin = x => (x instanceof L.PDFName ? x.asString() : '');
    const sayi = x => { x = oku(x); return x instanceof L.PDFNumber ? x.asNumber() : 0; };
    const hepsi = c.enumerateIndirectObjects().filter(([, o]) => o instanceof L.PDFRawStream && metin(oku(o.dict.get(ad('Subtype')))) === '/Image');
    for (const [, o] of hepsi) for (const k of ['SMask', 'Mask']) { const m = o.dict.get(ad(k)); if (m instanceof L.PDFRef) maske.add(m); }
    for (const [ref, o] of hepsi) {
      const d = o.dict, ham = o.contents, W = sayi(d.get(ad('Width'))), H = sayi(d.get(ad('Height')));
      if (maske.has(ref) || ham.length < 30000 || !W || !H) continue;
      if (oku(d.get(ad('Mask'))) instanceof L.PDFArray || String(oku(d.get(ad('ImageMask')))) === 'true') continue;
      if (d.get(ad('Decode'))) continue;
      let f = oku(d.get(ad('Filter'))), p = oku(d.get(ad('DecodeParms')));
      f = f instanceof L.PDFArray ? f.asArray().map(x => metin(oku(x))) : f ? [metin(f)] : [];
      if (p instanceof L.PDFArray) p = oku(p.get(p.size() - 1));
      const son = f[f.length - 1], sarma = f.slice(0, -1);
      if (!sarma.every(x => SARMAL[x])) continue;
      const ac = () => sarma.reduce((b, x) => SARMAL[x](b), ham);
      let coz = null;
      if (son === '/DCTDecode') {
        const jpeg = ac;
        let n = 0; try { n = jpegBilesen(jpeg()); } catch (e) { /* okunamadı */ }
        if (n === 1 || n === 3) coz = async () => {
          const b = new Blob([jpeg()], { type: 'image/jpeg' });
          try { return await createImageBitmap(b, { imageOrientation: 'none' }); } catch (e) { return createImageBitmap(b); }
        };
      } else if (son === '/FlateDecode' && sayi(d.get(ad('BitsPerComponent'))) === 8) {
        let cs = oku(d.get(ad('ColorSpace'))), renk = 0, palet = null;
        const temel = x => {
          x = oku(x);
          if (x instanceof L.PDFName) return { '/DeviceRGB': 3, '/DeviceGray': 1, '/CalRGB': 3, '/CalGray': 1 }[x.asString()] || 0;
          if (x instanceof L.PDFArray) { const t = metin(oku(x.get(0))); if (t === '/ICCBased') { const n = sayi(oku(x.get(1)).dict.get(ad('N'))); return n === 4 ? 0 : n; } return { '/CalRGB': 3, '/CalGray': 1 }[t] || 0; }
          return 0;
        };
        if (cs instanceof L.PDFArray && metin(oku(cs.get(0))) === '/Indexed') {
          const tb = temel(cs.get(1)), l = oku(cs.get(3));
          try { palet = l instanceof L.PDFRawStream ? (l.dict.get(ad('Filter')) ? K.fflate.unzlibSync(l.contents) : l.contents) : l.asBytes(); } catch (e) { palet = null; }
          if (palet && tb === 3) renk = 1; else palet = null;
        } else renk = temel(cs);
        const th = p instanceof L.PDFDict ? sayi(p.get(ad('Predictor'))) : 0;
        if (renk) coz = async () => {
          let v = K.fflate.unzlibSync(ac());
          if (th > 1) v = tahminCoz(v, th, renk, W);
          if (v.length < W * H * renk) throw new Error('eksik');
          const im = new ImageData(W, H), e = im.data;
          for (let i = 0, j = 0; i < W * H; i++, j += 4) {
            if (palet) { const q = v[i] * 3; e[j] = palet[q]; e[j + 1] = palet[q + 1]; e[j + 2] = palet[q + 2]; }
            else if (renk === 1) e[j] = e[j + 1] = e[j + 2] = v[i];
            else { e[j] = v[i * 3]; e[j + 1] = v[i * 3 + 1]; e[j + 2] = v[i * 3 + 2]; }
            e[j + 3] = 255;
          }
          return createImageBitmap(im);
        };
      }
      if (coz) liste.push({ ref, eski: ham.length, coz, smask: d.get(ad('SMask')) });
    }
    return liste;
  }

  async function sikistir(t, sinir, kalite) {
    const oran = BD.oranla(t.width, t.height, sinir);
    let y = t;
    if (oran < 1 || !t.getContext) {
      y = BD.tuval(t.width * oran, t.height * oran, '#fff');
      const c = y.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, y.width, y.height);
    }
    const r = { veri: await BD.tuvalBayt(y, 'image/jpeg', kalite), en: y.width, boy: y.height };
    if (y !== t) BD.birak(y);
    return r;
  }

  // Örnek öğelerden, hedefe sığan ilk basamağı kestirir. "olc(tuval, basamak)" bayt döndürür.
  const ornekSec = (l, n) => { const s = l.slice().sort((a, b) => b.eski - a.eski); return s.length <= n ? s : Array.from({ length: n }, (_, i) => s[Math.floor(i * (s.length - 1) / (n - 1))]); };

  async function pdfResimleri(bayt, hedef, ilerleme) {
    const L = await BD.pdfLib(); await BD.zip();
    const doc = await BD.pdfDuzenle(bayt);
    BD.pdfAyikla(L, doc);
    const res = resimleriTopla(L, doc);
    const kaydet = () => doc.save({ useObjectStreams: true, updateFieldAppearances: false });
    let enIyi = await kaydet();
    if (enIyi.length > bayt.length) enIyi = bayt;
    if (enIyi.length <= hedef || !res.length) return { veri: enIyi, tuttu: enIyi.length <= hedef, resim: res.length };
    const sabit = Math.max(0, enIyi.length - res.reduce((s, r) => s + r.eski, 0));

    const ornek = ornekSec(res, 5), tahmin = BASAMAK.map(() => ({ y: 0, e: 0 }));
    for (const r of ornek) {
      let t; try { t = await r.coz(); } catch (e) { r.bozuk = true; continue; }
      for (let i = 0; i < BASAMAK.length; i++) { const s = await sikistir(t, kenar(BASAMAK[i][0]), BASAMAK[i][1]); tahmin[i].y += Math.min(s.veri.length, r.eski); tahmin[i].e += r.eski; }
      BD.birak(t);
    }
    const topR = res.reduce((s, r) => s + r.eski, 0);
    let b = tahmin.findIndex(x => x.e && sabit + topR * x.y / x.e <= hedef * 0.96);
    if (b < 0) b = BASAMAK.length - 1;
    for (; b < BASAMAK.length; b++) {
      for (let i = 0; i < res.length; i++) {
        const r = res[i];
        if (ilerleme) ilerleme(i + 1, res.length);
        if (r.bozuk) continue;
        try {
          const t = await r.coz(), s = await sikistir(t, kenar(BASAMAK[b][0]), BASAMAK[b][1]);
          BD.birak(t);
          if (s.veri.length >= r.eski) continue;
          const y = doc.context.stream(s.veri, { Type: 'XObject', Subtype: 'Image', Width: s.en, Height: s.boy, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
          if (r.smask) y.dict.set(L.PDFName.of('SMask'), r.smask);
          doc.context.assign(r.ref, y);
        } catch (e) { r.bozuk = true; }
      }
      const v = await kaydet();
      if (v.length < enIyi.length) enIyi = v;
      if (v.length <= hedef) return { veri: v, tuttu: true, resim: res.length };
    }
    return { veri: enIyi, tuttu: false, resim: res.length };
  }

  // Bütün sayfaları görüntüye çevirerek küçültür (yazılar seçilemez olur).
  async function pdfGoruntu(bayt, hedef, ilerleme) {
    const L = await BD.pdfLib(), k = await BD.kaynakAc({ tur: 'pdf', veri: bayt });
    try {
      const pay = (hedef * 0.94 - 4000) / k.adet, ornek = [...new Set([1, Math.ceil(k.adet / 2), k.adet])];
      let b = BASAMAK.length - 1;
      const t = []; for (const no of ornek) t.push(await k.ciz(no, kenar(200)));
      for (let i = 3; i < BASAMAK.length; i++) {
        let s = 0; for (const x of t) s += (await sikistir(x, kenar(BASAMAK[i][0]), BASAMAK[i][1])).veri.length;
        if (s / t.length <= pay) { b = i; break; }
      }
      t.forEach(BD.birak);
      let enIyi = null;
      for (; b < BASAMAK.length; b++) {
        const doc = await L.PDFDocument.create();
        for (let no = 1; no <= k.adet; no++) {
          if (ilerleme) ilerleme(no, k.adet);
          const o = await k.boyut(no), x = await k.ciz(no, kenar(BASAMAK[b][0]));
          const g = await doc.embedJpg(await BD.tuvalBayt(x, 'image/jpeg', BASAMAK[b][1])); BD.birak(x);
          doc.addPage([o.en, o.boy]).drawImage(g, { x: 0, y: 0, width: o.en, height: o.boy });
        }
        const v = await doc.save();
        if (!enIyi || v.length < enIyi.length) enIyi = v;
        if (v.length <= hedef) break;
      }
      return { veri: enIyi, tuttu: enIyi.length <= hedef };
    } finally { await k.kapat(); }
  }

  /* Dosyayı "hedef" bayta indirir. secenek.goruntu: sayfaları görüntüye çevir.
     Sonuç: { veri, uz, tip, tuttu, goruntuOlur } */
  BD.kucult = async function (dosya, hedef, secenek, ilerleme) {
    const s = secenek || {};
    if (dosya.tur === 'resim' || dosya.tur === 'tiff') {
      const k = await BD.kaynakAc(dosya);
      try {
        const pay = hedef * 0.97 / k.adet, cik = [];
        for (let no = 1; no <= k.adet; no++) {
          if (ilerleme) ilerleme(no, k.adet);
          const t = await k.ciz(no, kenar(400));
          let r = null;
          for (const [d, q] of [[400, 0.88], ...BASAMAK, [60, 0.2], [45, 0.2]]) { r = await sikistir(t, kenar(d), q); if (r.veri.length <= pay) break; }
          BD.birak(t);
          cik.push({ veri: r.veri, en: r.en, boy: r.boy, dpi: Math.max(r.en, r.boy) / 11.69 });
        }
        const veri = dosya.tur === 'tiff' ? BD.tiffYaz(cik) : cik[0].veri;
        return { veri, uz: dosya.tur === 'tiff' ? '.tif' : '.jpg', tip: BD.MIME[dosya.tur === 'tiff' ? 'tiff' : 'jpg'], tuttu: veri.length <= hedef };
      } finally { await k.kapat(); }
    }
    const bayt = await BD.pdfeCevir(dosya);
    const r = s.goruntu ? await pdfGoruntu(bayt, hedef, ilerleme) : await pdfResimleri(bayt, hedef, ilerleme);
    return { veri: r.veri, uz: '.pdf', tip: BD.MIME.pdf, tuttu: r.tuttu, goruntuOlur: !s.goruntu && !r.tuttu };
  };
})(typeof self !== 'undefined' ? self : this);
