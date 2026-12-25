/* Belge Dönüştür: kırpma ekranı. Köşeler ve kenarlar parmakla çekilir;
   sürüklerken büyüteç köşeyi gösterir, cetvel eğimi düzeltir. */

(function () {
  'use strict';
  const { $, bildir, calis, git, cikis, veriAl, sonuc, bosAd, adsiz, imzaUyari } = window.UY;
  const BD = window.BD;
  // s: sayfa başına durum { q, don, aci, a4, serbest, dokundu }
  const S = { b: null, d: null, k: null, no: 1, s: {}, tum: false, W: 1, H: 1, x: 0, y: 0, sira: 0 };
  const TAM = () => [[0, 0], [1, 0], [1, 1], [0, 1]];
  const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));
  const c = () => S.s[S.no];

  window.UY.kirpAc = async b => {
    const r = await calis('Belge açılıyor', async () => { const d = await veriAl(b); return { d, k: await BD.kaynakAc(d) }; });
    if (!r) return;
    Object.assign(S, { b, d: r.d, k: r.k, no: 1, s: {}, tum: false });
    git('kirp');
    await sayfa(1);
  };
  cikis.kirp = () => { S.sira++; if (S.k) S.k.kapat(); S.k = null; S.d = null; BD.birak($('kTuval')); };
  $('kKapat').addEventListener('click', () => git('giris'));

  async function sayfa(no) {
    const sira = ++S.sira, k = S.k;
    try {
      const t = await k.ciz(no, 1600), metinli = S.s[no] ? !S.s[no].serbest : await k.metinli(no);
      if (sira !== S.sira) { BD.birak(t); return; }
      S.no = no;
      if (!S.s[no]) {
        S.s[no] = { q: TAM(), don: 0, aci: 0, a4: false, serbest: !metinli, dokundu: false };
        // Fotoğrafta kağıt kendiliğinden bulunur; taranmış ya da yazılı sayfa tam çerçeveyle başlar.
        if (!metinli) { const o = BD.kenarBul(t); if (o && o.tur === 'kagit') { S.s[no].q = o.q; S.s[no].dokundu = true; } }
      }
      tuvaleKoy(BD.dondur(t, c().don));
      yerlestir();
    } catch (e) { if (sira === S.sira) bildir(e && e.kullaniciya ? e.message : 'Sayfa açılamadı.'); }
  }
  function tuvaleKoy(t) { const y = $('kTuval'); y.width = t.width; y.height = t.height; y.getContext('2d').drawImage(t, 0, 0); BD.birak(t); }

  function yerlestir() {
    if (!S.k || !c()) return;
    const a = $('kAlan').getBoundingClientRect(), t = $('kTuval'), o = Math.min((a.width - 64) / t.width, (a.height - 36) / t.height);
    S.W = t.width * o; S.H = t.height * o; S.x = (a.width - S.W) / 2; S.y = (a.height - S.H) / 2;
    Object.assign($('kSayfa').style, { left: S.x + 'px', top: S.y + 'px', width: S.W + 'px', height: S.H + 'px' });
    ciz();
  }
  window.addEventListener('resize', yerlestir);

  const ekranda = q => q.map(([x, y]) => [S.x + x * S.W, S.y + y * S.H]);
  const orana = p => p.map(([x, y]) => [(x - S.x) / S.W, (y - S.y) / S.H]);
  const orta = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dereceYaz = a => (Math.round(a * 10) / 10).toString().replace('.', ',').replace('-', '−') + '°';

  function ciz() {
    const s = c(), p = ekranda(s.q), yol = 'M' + p.map(k => k[0].toFixed(1) + ' ' + k[1].toFixed(1)).join('L') + 'z';
    $('kMaske').setAttribute('d', `M${S.x} ${S.y}h${S.W}v${S.H}h${-S.W}z${yol}`);
    $('kCizgi').setAttribute('d', yol);
    $('kTutamak').innerHTML = p.map((a, i) => { const b = p[(i + 1) % 4], m = orta(a, b), g = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; return `<rect x="${m[0] - 14}" y="${m[1] - 4.5}" width="28" height="9" rx="3.5" transform="rotate(${g} ${m[0]} ${m[1]})"/>`; }).join('') + p.map(a => `<circle cx="${a[0]}" cy="${a[1]}" r="11.5"/>`).join('');
    $('kDerece').textContent = dereceYaz(s.aci); $('kCetvel').setAttribute('aria-valuenow', s.aci);
    $('kCizgiler').style.transform = `translateX(${-s.aci * 12}px)`;
    $('kA4').setAttribute('aria-pressed', String(s.a4));
    const cok = S.k.adet > 1;
    $('kSayfaHap').hidden = $('kTum').hidden = !cok;
    $('kTum').setAttribute('aria-pressed', String(S.tum));
    $('kSayfaNo').textContent = S.no + ' / ' + S.k.adet; $('kOnceki').disabled = S.no <= 1; $('kSonraki').disabled = S.no >= S.k.adet;
  }

  /* ---------- Sürükleme ---------- */

  let t = null;
  const alan = $('kAlan');
  const nokta = e => { const r = alan.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const icinde = (p, q) => { let v = false; for (let i = 0, j = 3; i < 4; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) v = !v; return v; };
  alan.addEventListener('pointerdown', e => {
    if (!S.k || !c() || t) return;
    const n = nokta(e), p = ekranda(c().q); let en = 40, tut = null;
    p.forEach((a, i) => { const u = Math.hypot(a[0] - n[0], a[1] - n[1]); if (u < en) { en = u; tut = { kose: i }; } });
    if (!tut) { en = 34; p.forEach((a, i) => { const m = orta(a, p[(i + 1) % 4]), u = Math.hypot(m[0] - n[0], m[1] - n[1]); if (u < en) { en = u; tut = { kenar: i }; } }); }
    if (!tut && icinde(n, p)) tut = { hepsi: true };
    if (!tut) return;
    e.preventDefault(); alan.setPointerCapture(e.pointerId);
    t = Object.assign(tut, { id: e.pointerId, n, p });
    if (tut.kose != null) mercek(p[tut.kose]);
  });
  alan.addEventListener('pointermove', e => {
    if (!t || e.pointerId !== t.id) return;
    const n = nokta(e), dx = n[0] - t.n[0], dy = n[1] - t.n[1], s = c(), p = t.p.map(a => a.slice());
    const kis = a => [sinirla(a[0], S.x, S.x + S.W), sinirla(a[1], S.y, S.y + S.H)];
    if (t.hepsi) {
      const xs = p.map(a => a[0]), ys = p.map(a => a[1]);
      const mx = sinirla(dx, Math.min(0, S.x - Math.min(...xs)), Math.max(0, S.x + S.W - Math.max(...xs))), my = sinirla(dy, Math.min(0, S.y - Math.min(...ys)), Math.max(0, S.y + S.H - Math.max(...ys)));
      p.forEach(a => { a[0] += mx; a[1] += my; });
    } else if (s.serbest) {
      if (t.kose != null) p[t.kose] = kis([p[t.kose][0] + dx, p[t.kose][1] + dy]);
      else for (const i of [t.kenar, (t.kenar + 1) % 4]) p[i] = kis([p[i][0] + (t.kenar % 2 ? dx : 0), p[i][1] + (t.kenar % 2 ? 0 : dy)]);
    } else dikKose(p, t, dx, dy, s.a4, kis);
    if (alanOlc(p) < 900) return;
    s.q = orana(p); s.dokundu = true; ciz();
    if (t.kose != null) mercek(ekranda(s.q)[t.kose]);
  });
  const birak = e => { if (t && e.pointerId === t.id) { t = null; $('kMercek').hidden = true; } };
  alan.addEventListener('pointerup', birak); alan.addEventListener('pointercancel', birak);
  const alanOlc = q => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % 4]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);

  // Yazılı sayfada çerçeve dikdörtgen kalır: karşı köşe sabit tutulup yeni en ve boy bulunur.
  function dikKose(p, t, dx, dy, a4, kis) {
    const uz = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), en = uz(p[0], p[1]), boy = uz(p[0], p[3]);
    const X = [(p[1][0] - p[0][0]) / en, (p[1][1] - p[0][1]) / en], Y = [(p[3][0] - p[0][0]) / boy, (p[3][1] - p[0][1]) / boy];
    let l = 0, u = 0, r = en, d = boy;   // p[0] köşesine göre
    const kose = t.kose != null ? kis([p[t.kose][0] + dx, p[t.kose][1] + dy]) : null;
    const vx = kose ? kose[0] - p[t.kose][0] : dx, vy = kose ? kose[1] - p[t.kose][1] : dy, a = vx * X[0] + vy * X[1], b = vx * Y[0] + vy * Y[1];
    const sol = t.kose === 0 || t.kose === 3 || t.kenar === 3, sag = t.kose === 1 || t.kose === 2 || t.kenar === 1, ust = t.kose === 0 || t.kose === 1 || t.kenar === 0, alt = t.kose === 2 || t.kose === 3 || t.kenar === 2;
    if (sol) l = Math.min(a, en - 24); if (sag) r = Math.max(24, en + a); if (ust) u = Math.min(b, boy - 24); if (alt) d = Math.max(24, boy + b);
    if (a4) { const o = boy >= en ? Math.SQRT2 : 1 / Math.SQRT2; if (t.kenar === 0 || t.kenar === 2) r = l + (d - u) / o; else if (ust) u = d - (r - l) * o; else d = u + (r - l) * o; }
    const q = [[l, u], [r, u], [r, d], [l, d]].map(([x, y]) => [p[0][0] + x * X[0] + y * Y[0], p[0][1] + x * X[1] + y * Y[1]]);
    if (q.some(k => k[0] < S.x - 1 || k[1] < S.y - 1 || k[0] > S.x + S.W + 1 || k[1] > S.y + S.H + 1)) {
      // Eğim yokken kenara dayanır; eğikken sayfa dışına taşan hareket alınmaz.
      if (Math.abs(X[1]) > 1e-3 || a4) return;
      q.forEach((k, i) => { q[i] = kis(k); });
    }
    q.forEach((k, i) => { p[i] = k; });
  }

  function mercek(n) {
    const m = $('kMercek'), y = m.firstElementChild, x = y.getContext('2d'), tv = $('kTuval'), z = 2, o = tv.width / S.W, g = 58 / z * o;
    const mx = (n[0] - S.x) * o, my = (n[1] - S.y) * o;
    x.fillStyle = '#0b1830'; x.fillRect(0, 0, 240, 240); x.drawImage(tv, mx - g, my - g, 2 * g, 2 * g, 0, 0, 240, 240);
    const p = ekranda(c().q).map(a => [(a[0] - n[0]) * z * 240 / 116 + 120, (a[1] - n[1]) * z * 240 / 116 + 120]);
    x.strokeStyle = '#8fd4ff'; x.lineWidth = 4; x.beginPath(); p.forEach((a, i) => (i ? x.lineTo(...a) : x.moveTo(...a))); x.closePath(); x.stroke();
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(120, 102); x.lineTo(120, 138); x.moveTo(102, 120); x.lineTo(138, 120); x.stroke();
    const w = alan.clientWidth, ust = n[1] > 150;
    m.style.left = sinirla(n[0] - 58 + (ust ? 0 : n[0] < w / 2 ? 96 : -96), 8, w - 124) + 'px'; m.style.top = (ust ? n[1] - 150 : Math.max(4, n[1] - 30)) + 'px';
    m.hidden = false;
  }

  /* ---------- Eğim, otomatik, döndür, A4 ---------- */

  function egim(yeni) {
    const s = c(); if (!s) return;
    yeni = sinirla(Math.round(yeni * 2) / 2, -20, 20); const f = (yeni - s.aci) * Math.PI / 180; if (!f) return;
    const p = ekranda(s.q), m = [0, 1].map(i => p.reduce((t, a) => t + a[i], 0) / 4), C = Math.cos(f), N = Math.sin(f);
    s.q = orana(p.map(([x, y]) => [m[0] + (x - m[0]) * C - (y - m[1]) * N, m[1] + (x - m[0]) * N + (y - m[1]) * C]));
    s.aci = yeni; s.dokundu = true; ciz();
  }
  let ct = null, cSon = 0;
  const cet = $('kCetvel');
  cet.addEventListener('pointerdown', e => { if (!c()) return; ct = { id: e.pointerId, x: e.clientX, a: c().aci }; cet.setPointerCapture(e.pointerId); if (Date.now() - cSon < 300) { egim(0); ct = null; } cSon = Date.now(); });
  cet.addEventListener('pointermove', e => { if (ct && e.pointerId === ct.id) egim(ct.a - (e.clientX - ct.x) / 12); });
  cet.addEventListener('pointerup', () => { ct = null; }); cet.addEventListener('pointercancel', () => { ct = null; });
  cet.addEventListener('keydown', e => { const y = e.key === 'ArrowRight' ? 0.5 : e.key === 'ArrowLeft' ? -0.5 : 0; if (y) { e.preventDefault(); egim(c().aci + y); } });

  $('kOto').addEventListener('click', () => {
    const s = c(); if (!s) return;
    const o = BD.kenarBul($('kTuval'));
    if (!o) { s.q = TAM(); s.aci = 0; ciz(); bildir('Belgenin kenarı bulunamadı; köşeleri elle çekin.'); return; }
    if (s.serbest) s.q = o.q;
    else { const xs = o.q.map(a => a[0]), ys = o.q.map(a => a[1]), L = Math.min(...xs), R = Math.max(...xs), U = Math.min(...ys), D = Math.max(...ys); s.q = [[L, U], [R, U], [R, D], [L, D]]; }
    s.aci = 0; s.dokundu = true; if (s.a4) a4Uygula(s); ciz();
  });
  $('kDon').addEventListener('click', () => {
    const s = c(); if (!s) return;
    const y = $('kTuval'), e = BD.tuval(y.width, y.height); e.getContext('2d').drawImage(y, 0, 0);
    tuvaleKoy(BD.dondur(e, 1));
    s.don = (s.don + 1) % 4; s.dokundu = true;
    const g = s.q.map(([a, b]) => [1 - b, a]); s.q = [g[3], g[0], g[1], g[2]];
    yerlestir();
  });
  // Yazılı sayfada çerçeveyi A4 oranına getirir; fotoğrafta oran kaydederken uygulanır.
  function a4Uygula(s) {
    if (s.serbest) return;
    const p = ekranda(s.q), uz = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), en = uz(p[0], p[1]), boy = uz(p[0], p[3]), o = boy >= en ? Math.SQRT2 : 1 / Math.SQRT2;
    const e2 = Math.min(en, boy / o), b2 = e2 * o, m = [0, 1].map(i => p.reduce((t, a) => t + a[i], 0) / 4);
    s.q = orana(p.map(a => { const X = [(p[1][0] - p[0][0]) / en, (p[1][1] - p[0][1]) / en], Y = [(p[3][0] - p[0][0]) / boy, (p[3][1] - p[0][1]) / boy], v = [a[0] - m[0], a[1] - m[1]]; const x = Math.sign(v[0] * X[0] + v[1] * X[1]) * e2 / 2, y = Math.sign(v[0] * Y[0] + v[1] * Y[1]) * b2 / 2; return [m[0] + x * X[0] + y * Y[0], m[1] + x * X[1] + y * Y[1]]; }));
  }
  $('kA4').addEventListener('click', () => { const s = c(); if (!s) return; s.a4 = !s.a4; s.dokundu = true; if (s.a4) { a4Uygula(s); if (s.serbest) bildir('Kaydedilen sayfa A4 oranında olacak.'); } ciz(); });
  $('kOnceki').addEventListener('click', () => sayfa(S.no - 1)); $('kSonraki').addEventListener('click', () => sayfa(S.no + 1));
  $('kTum').addEventListener('click', () => { S.tum = !S.tum; ciz(); if (S.tum) bildir('Bu çerçeve bütün sayfalara uygulanacak.'); });

  $('kTamam').addEventListener('click', async () => {
    if (!c()) return;
    const su = c(), ayar = no => { const s = S.tum ? su : S.s[no]; return s && (s.dokundu || S.b.tur === 'resim') ? s : null; };
    if (!su.dokundu && !Object.values(S.s).some(s => s.dokundu)) { bildir('Önce köşeleri çekin ya da Otomatik’e dokunun.'); return; }
    const r = await calis('Kırpılıyor', async il => { const x = await BD.kirp(S.d, S.k, ayar, il); x.imza = await imzaUyari(S.d); return x; });
    if (r) sonuc('Kırpıldı', bosAd(adsiz(S.b.ad).replace(/-kirpik( \d+)?$/, '') + '-kirpik' + r.uz), r, r.imza);
  });
})();
