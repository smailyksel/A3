/* Belge Dönüştür: kırpma.

   Köşeler [sol üst, sağ üst, sağ alt, sol alt] sırasıyla, sayfanın ekranda
   görünen (döndürülmüş) halinin 0-1 oranlarıdır. Metinli PDF sayfaları metin
   olarak kırpılır; fotoğraf ve taranmış sayfalarda eğik köşeler düzeltilir. */

(function (K) {
  'use strict';
  const BD = K.BD;
  const uz = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const alan = q => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - r[0] * p[1]; }, 0) / 2);

  // Fotoğraftaki kağıdın köşelerini, olmazsa sayfadaki yazılı alanı bulur.
  BD.kenarBul = function (tuval) {
    const oran = Math.min(1, 320 / Math.max(tuval.width, tuval.height));
    const t = BD.tuval(tuval.width * oran, tuval.height * oran, '#fff'), W = t.width, H = t.height, N = W * H;
    const c = t.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high'; c.drawImage(tuval, 0, 0, W, H);
    const v = c.getImageData(0, 0, W, H).data, g = new Uint8Array(N);
    BD.birak(t);
    for (let i = 0; i < N; i++) g[i] = (v[i * 4] * 77 + v[i * 4 + 1] * 150 + v[i * 4 + 2] * 29) >> 8;
    // Eşik (Otsu)
    const h = new Float64Array(256); for (let i = 0; i < N; i++) h[g[i]]++;
    let top = 0; for (let i = 0; i < 256; i++) top += i * h[i];
    let wB = 0, sB = 0, en = -1, esik = 128;
    for (let i = 0; i < 256; i++) {
      wB += h[i]; if (!wB) continue; const wF = N - wB; if (!wF) break;
      sB += i * h[i]; const f = sB / wB - (top - sB) / wF, d = wB * wF * f * f;
      if (d > en) { en = d; esik = i; }
    }
    // En büyük açık renkli bölge
    const et = new Int32Array(N), yigin = new Int32Array(N);
    let enB = 0, enE = 0, no = 0;
    for (let s = 0; s < N; s++) {
      if (et[s] || g[s] <= esik) continue;
      let n = 0, b = 0; yigin[n++] = s; et[s] = ++no;
      while (n) {
        const p = yigin[--n], x = p % W; b++;
        if (x > 0 && !et[p - 1] && g[p - 1] > esik) { et[p - 1] = no; yigin[n++] = p - 1; }
        if (x < W - 1 && !et[p + 1] && g[p + 1] > esik) { et[p + 1] = no; yigin[n++] = p + 1; }
        if (p >= W && !et[p - W] && g[p - W] > esik) { et[p - W] = no; yigin[n++] = p - W; }
        if (p < N - W && !et[p + W] && g[p + W] > esik) { et[p + W] = no; yigin[n++] = p + W; }
      }
      if (b > enB) { enB = b; enE = no; }
    }
    const uc = [[Infinity], [-Infinity], [-Infinity], [Infinity]];
    for (let p = 0; p < N; p++) if (et[p] === enE) {
      const x = p % W, y = (p / W) | 0, a = x + y, f = x - y;
      if (a < uc[0][0]) uc[0] = [a, x, y];
      if (f > uc[1][0]) uc[1] = [f, x + 1, y];
      if (a > uc[2][0]) uc[2] = [a, x + 1, y + 1];
      if (f < uc[3][0]) uc[3] = [f, x, y + 1];
    }
    const q = uc.map(u => [u[1] / W, u[2] / H]), A = alan(q);
    if (A > 0.15 && A < 0.95 && enB / N > A * 0.72 && enB / N < A * 1.12) return { q, tur: 'kagit' };

    // Kağıt bütün kareyi kaplıyor: yazılı alan, çevresinde pay bırakılarak alınır.
    const sat = new Float64Array(H), sut = new Float64Array(W);
    let zemin = 0; { let k = 0; for (let i = 255; i >= 0; i--) { k += h[i]; if (k > N * 0.5) { zemin = i; break; } } }
    for (let p = 0; p < N; p++) if (g[p] < zemin - 48) { sat[(p / W) | 0]++; sut[p % W]++; }
    const ilk = (d, e) => d.findIndex(x => x >= e), son = (d, e) => { let i = d.length - 1; while (i >= 0 && d[i] < e) i--; return i; };
    const y0 = ilk(sat, 2), y1 = son(sat, 2), x0 = ilk(sut, 2), x1 = son(sut, 2);
    if (y0 < 0 || x0 < 0 || x1 - x0 < W * 0.08 || y1 - y0 < H * 0.04) return null;
    const pay = 0.025 * Math.max(W, H);
    const L = Math.max(0, x0 - pay) / W, R = Math.min(W, x1 + 1 + pay) / W, U = Math.max(0, y0 - pay) / H, D = Math.min(H, y1 + 1 + pay) / H;
    return { q: [[L, U], [R, U], [R, D], [L, D]], tur: 'yazi' };
  };

  // Birim kareyi dört köşeye götüren dönüşüm.
  function donusum(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }

  // Tuvaldeki dörtgeni düz bir sayfa olarak çıkarır.
  BD.duzelt = function (tuval, q, a4, sinir) {
    const W = tuval.width, H = tuval.height, p = q.map(k => [k[0] * W, k[1] * H]);
    let en = Math.max(uz(p[0], p[1]), uz(p[3], p[2])), boy = Math.max(uz(p[0], p[3]), uz(p[1], p[2]));
    if (a4) { if (boy >= en) boy = en * Math.SQRT2; else en = boy * Math.SQRT2; }
    const oran = BD.oranla(en, boy, sinir || 4000);
    en = Math.max(8, Math.round(en * oran)); boy = Math.max(8, Math.round(boy * oran));
    const y = BD.tuval(en, boy), yc = y.getContext('2d'), cik = yc.createImageData(en, boy), o = new Uint32Array(cik.data.buffer), od = cik.data;
    const k = tuval.getContext('2d').getImageData(0, 0, W, H).data, m = donusum(p);
    const beyaz = 0xFFFFFFFF;
    for (let j = 0, z = 0; j < boy; j++) {
      const v = (j + 0.5) / boy;
      for (let i = 0; i < en; i++, z++) {
        const u = (i + 0.5) / en, w = m[6] * u + m[7] * v + 1;
        const x = (m[0] * u + m[1] * v + m[2]) / w - 0.5, r = (m[3] * u + m[4] * v + m[5]) / w - 0.5;
        if (x < -1 || r < -1 || x > W || r > H) { o[z] = beyaz; continue; }
        const xa = x < 0 ? 0 : x > W - 1 ? W - 1 : x, ra = r < 0 ? 0 : r > H - 1 ? H - 1 : r;
        const xi = xa | 0, ri = ra | 0, fx = xa - xi, fy = ra - ri;
        const a = (ri * W + xi) * 4, b = xi < W - 1 ? a + 4 : a, c = ri < H - 1 ? a + W * 4 : a, d = c + (b - a);
        const A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, D = fx * fy, t = z * 4;
        od[t] = k[a] * A + k[b] * B + k[c] * C + k[d] * D;
        od[t + 1] = k[a + 1] * A + k[b + 1] * B + k[c + 1] * C + k[d + 1] * D;
        od[t + 2] = k[a + 2] * A + k[b + 2] * B + k[c + 2] * C + k[d + 2] * D;
        od[t + 3] = 255;
      }
    }
    yc.putImageData(cik, 0, 0);
    return y;
  };

  /* Kırpmayı uygular.
     ayar(no) → null ya da { q, don (0-3), a4, serbest (köşeler bağımsız mı) }
     Sonuç: { veri, uz, tip } */
  BD.kirp = async function (dosya, kaynak, ayar, ilerleme) {
    const png = dosya.tur === 'resim' && BD.resimTipi(dosya.veri) === 'png';
    if (dosya.tur === 'resim') {
      const a = ayar(1), t = BD.dondur(await kaynak.ciz(1, 5000), a.don), y = BD.duzelt(t, a.q, a.a4, 5000);
      BD.birak(t);
      const veri = await BD.tuvalBayt(y, png ? 'image/png' : 'image/jpeg', 0.92); BD.birak(y);
      return { veri, uz: png ? '.png' : '.jpg', tip: BD.MIME[png ? 'png' : 'jpg'] };
    }
    if (dosya.tur === 'tiff') {
      const s = [];
      for (let no = 1; no <= kaynak.adet; no++) {
        if (ilerleme) ilerleme(no, kaynak.adet);
        const a = ayar(no); let t = await kaynak.ciz(no, 4000);
        if (a) { t = BD.dondur(t, a.don); const y = BD.duzelt(t, a.q, a.a4, 4000); BD.birak(t); t = y; }
        s.push({ veri: await BD.tuvalBayt(t, 'image/jpeg', 0.88), en: t.width, boy: t.height, dpi: Math.max(t.width, t.height) / 11.69 });
        BD.birak(t);
      }
      return { veri: BD.tiffYaz(s), uz: '.tif', tip: BD.MIME.tiff };
    }

    const L = await BD.pdfLib();
    const doc = await BD.pdfDuzenle(kaynak.pdfBayt);
    for (let no = 1; no <= kaynak.adet; no++) {
      const a = ayar(no);
      if (!a) continue;
      if (ilerleme) ilerleme(no, kaynak.adet);
      const s = doc.getPage(no - 1), kutu = s.getCropBox();
      const aci = (((s.getRotation().angle + a.don * 90) % 360) + 360) % 360, yan = aci % 180 === 90;
      const gE = yan ? kutu.height : kutu.width, gB = yan ? kutu.width : kutu.height;
      // Ekrandaki noktadan PDF koordinatına
      const nokta = ([x, y]) => {
        const u = x * gE, v = y * gB, W = kutu.width, H = kutu.height;
        const [px, py] = aci === 90 ? [v, u] : aci === 180 ? [W - u, v] : aci === 270 ? [W - v, H - u] : [u, H - v];
        return [kutu.x + px, kutu.y + py];
      };
      const duz = Math.abs(a.q[0][1] - a.q[1][1]) < 1e-3 && Math.abs(a.q[3][1] - a.q[2][1]) < 1e-3 && Math.abs(a.q[0][0] - a.q[3][0]) < 1e-3 && Math.abs(a.q[1][0] - a.q[2][0]) < 1e-3;
      const P = a.q.map(nokta);
      if (duz && !a.a4) {
        const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
        const x = Math.max(kutu.x, Math.min(...xs)), y = Math.max(kutu.y, Math.min(...ys));
        const w = Math.min(kutu.x + kutu.width, Math.max(...xs)) - x, h = Math.min(kutu.y + kutu.height, Math.max(...ys)) - y;
        s.setMediaBox(x, y, w, h); s.setCropBox(x, y, w, h); s.setRotation(L.degrees(aci));
      } else if (!a.serbest) {
        // Eğik ya da A4 çerçeve: sayfa, metni korunarak yeni sayfaya döndürülüp yerleştirilir.
        const w = uz(P[0], P[1]), h = uz(P[0], P[3]), fi = -Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]);
        const olc = a.a4 ? Math.min(BD.A4.en, BD.A4.boy) / Math.min(w, h) : 1;
        const g = await doc.embedPage(s, { left: kutu.x, bottom: kutu.y, right: kutu.x + kutu.width, top: kutu.y + kutu.height });
        const dx = (P[3][0] - kutu.x) * olc, dy = (P[3][1] - kutu.y) * olc, C = Math.cos(fi), S = Math.sin(fi);
        const y = doc.insertPage(no - 1, [w * olc, h * olc]);
        y.drawPage(g, { x: -(C * dx - S * dy), y: -(S * dx + C * dy), xScale: olc, yScale: olc, rotate: L.radians(fi) });
        doc.removePage(no);
      } else {
        const t = BD.dondur(await kaynak.ciz(no, 3200), a.don), y = BD.duzelt(t, a.q, a.a4, 3200), olc = gE / t.width;
        BD.birak(t);
        const g = await doc.embedJpg(await BD.tuvalBayt(y, 'image/jpeg', 0.88));
        let en = y.width * olc, boy = y.height * olc;
        if (a.a4) { const f = Math.min(BD.A4.en, BD.A4.boy) / Math.min(en, boy); en *= f; boy *= f; }
        BD.birak(y);
        doc.insertPage(no - 1, [en, boy]).drawImage(g, { x: 0, y: 0, width: en, height: boy });
        doc.removePage(no);
      }
    }
    await doc.flush();
    BD.pdfAyikla(L, doc);
    return { veri: await doc.save({ updateFieldAppearances: false }), uz: '.pdf', tip: BD.MIME.pdf };
  };
})(typeof self !== 'undefined' ? self : this);
