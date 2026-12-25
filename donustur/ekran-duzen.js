/* Belge Dönüştür: düzenleme ekranı. Yazı, çizim, karalama, imza ve döndürme.

   Yapılanlar sayfa başına tutulur: { don, sil, ogeler: [yazı/imza], cizgiler,
   karala: [{x, y, en, boy, kesin}] }. Kaydederken yazı, çizim ve imzalar tek
   saydam görüntü olarak basılır; karalanan sayfa BD.duzenUygula ile görüntüye
   çevrilir ve altındaki yazı dosyadan silinir. */

(function () {
  'use strict';
  const { $, ikon, bildir, calis, panoAc, sor, git, cikis, veriAl, sonuc, bosAd, adsiz, imzaUyari, IMZA, pano } = window.UY;
  const BD = window.BD;
  const S = { b: null, bayt: null, k: null, no: 1, s: [], arac: null, renk: '#1b2a6b', sec: null, gecmis: [], sira: 0, W: 1, H: 1, z: 1, zx: 0, zy: 0 };
  const sinirla = (v, a, b) => Math.max(a, Math.min(b, v));
  const c = () => S.s[S.no - 1];
  let sayac = 0;

  window.UY.duzenAc = async (b, arac) => {
    const r = await calis('Belge açılıyor', async il => { const d = await veriAl(b), bayt = await BD.tamSayfaPdf(d, il); return { bayt, k: await BD.kaynakAc({ tur: 'pdf', veri: bayt }), imza: await imzaUyari(d) }; });
    if (!r) return;
    Object.assign(S, { b, bayt: r.bayt, k: r.k, imza: r.imza, no: 1, sec: null, gecmis: [], s: Array.from({ length: r.k.adet }, () => ({ don: 0, sil: false, ogeler: [], cizgiler: [], karala: [] })) });
    git('duzen'); aracSec(null);
    await sayfa(1);
    if (arac === 'imza') imzaKoy();
  };
  cikis.duzen = () => { S.sira++; if (S.k) S.k.kapat(); S.k = null; S.bayt = null; S.s = []; BD.birak($('zTuval')); BD.birak($('zKalem')); $('zKatman').innerHTML = ''; };

  const degisti = () => S.s.some(s => s.don || s.sil || s.ogeler.length || s.cizgiler.length || s.karala.length);
  $('zGeri').addEventListener('click', async () => { if (!degisti() || await sor('Değişiklikler bırakılsın mı?', 'Kaydetmediğiniz düzenlemeler silinir.', 'Bırak', 1)) git('giris'); });

  /* ---------- Sayfa ---------- */

  async function sayfa(no) {
    if (!S.k || no < 1 || no > S.k.adet) return;
    const sira = ++S.sira;
    S.no = no; S.sec = null; durum();
    try {
      const t = BD.dondur(await S.k.ciz(no, 2200), c().don);
      if (sira !== S.sira) { BD.birak(t); return; }
      const y = $('zTuval'); y.width = t.width; y.height = t.height; y.getContext('2d').drawImage(t, 0, 0);
      $('zKalem').width = t.width; $('zKalem').height = t.height; BD.birak(t);
      S.z = 1; yerlestir(); katman(); kalemCiz();
    } catch (e) { if (sira === S.sira) bildir('Sayfa görüntülenemedi.'); }
  }
  function yerlestir() {
    if (!S.k || !$('zTuval').width) return;
    const m = $('zMasa'), y = $('zTuval'), o = Math.min(m.clientWidth / y.width, m.clientHeight / y.height);
    S.W = y.width * o; S.H = y.height * o;
    $('zKagit').style.width = S.W + 'px'; $('zKagit').style.height = S.H + 'px';
    S.zx = (m.clientWidth - S.W * S.z) / 2; S.zy = S.H * S.z > m.clientHeight - 90 ? 0 : (m.clientHeight - 80 - S.H * S.z) / 2;
    S.zy = Math.max(0, S.zy); donustur();
  }
  function donustur() {
    const m = $('zMasa'), w = S.W * S.z, h = S.H * S.z;
    if (S.z > 1) { S.zx = w > m.clientWidth ? sinirla(S.zx, m.clientWidth - w, 0) : (m.clientWidth - w) / 2; S.zy = sinirla(S.zy, Math.min(0, m.clientHeight - 90 - h), 0); }
    $('zKagit').style.transform = `translate(${S.zx}px,${S.zy}px) scale(${S.z})`;
  }
  window.addEventListener('resize', () => { if (document.activeElement && document.activeElement.isContentEditable) return; yerlestir(); katman(); });

  const bekleyen = () => S.s.reduce((t, s) => t + (s.sil ? 0 : s.karala.filter(k => !k.kesin).length), 0);
  function durum() {
    if (!S.k) return;
    const n = bekleyen(), kesin = S.s.reduce((t, s) => t + s.karala.filter(k => k.kesin).length, 0);
    $('zSayfa').textContent = 'Sayfa ' + S.no + ' / ' + S.k.adet;
    $('zDurum').textContent = n ? n + ' yer karalandı' : kesin ? kesin + ' yer silindi' : { yazi: 'Yazı ekle', kalem: 'Çiz', karala: 'Karala' }[S.arac] || adsiz(S.b.ad);
    $('zKalici').hidden = !n;
    $('zOnceki').hidden = $('zSonraki').hidden = S.k.adet < 2;
    $('zOnceki').disabled = S.no <= 1; $('zSonraki').disabled = S.no >= S.k.adet;
    $('zGeral').disabled = !S.gecmis.length;
    ekCubuk();
  }
  $('zOnceki').addEventListener('click', () => sayfa(S.no - 1)); $('zSonraki').addEventListener('click', () => sayfa(S.no + 1));

  // Geri alma: her adım, sayfanın değişmeden önceki halini tutar.
  function hatirla() { const s = c(); S.gecmis.push({ no: S.no, s: { don: s.don, sil: s.sil, ogeler: s.ogeler.map(o => ({ ...o })), cizgiler: s.cizgiler.slice(), karala: s.karala.map(k => ({ ...k })) } }); if (S.gecmis.length > 60) S.gecmis.shift(); }
  $('zGeral').addEventListener('click', () => { const g = S.gecmis.pop(); if (!g) return; const don = S.s[g.no - 1].don !== g.s.don; S.s[g.no - 1] = g.s; S.sec = null; if (g.no !== S.no || don) sayfa(g.no); else { katman(); kalemCiz(); } durum(); });

  /* ---------- Araçlar ---------- */

  function aracSec(a) {
    S.arac = a; if (a) S.sec = null;
    $('zAraclar').querySelectorAll('button').forEach(d => d.setAttribute('aria-pressed', String(d.dataset.arac === a)));
    if (S.k) { katman(); durum(); }
  }
  $('zAraclar').addEventListener('click', e => {
    const d = e.target.closest('button'); if (!d || !S.k) return;
    const a = d.dataset.arac;
    if (a === 'imza') { aracSec(null); imzaKoy(); return; }
    if (a === 'dondur') { dondur(); return; }
    aracSec(S.arac === a ? null : a);
  });
  function dondur() {
    hatirla(); const s = c(), oran = S.H / S.W; s.don = (s.don + 1) % 4;
    s.cizgiler = s.cizgiler.map(z => ({ ...z, kal: z.kal / oran, n: z.n.map(([x, y]) => [1 - y, x]) }));
    s.karala = s.karala.map(k => ({ ...k, x: 1 - k.y - k.boy, y: k.x, en: k.boy, boy: k.en }));
    // Yazı ve imzalar dik kalır; merkezleri sayfayla birlikte döner.
    s.ogeler = s.ogeler.map(o => { const h = boyu(o), mx = o.x + o.en / 2, my = o.y + h / 2, en = o.en / oran; const y = { ...o, en, boyut: o.boyut ? o.boyut / oran : 0 }; const h2 = h * oran; y.x = sinirla(1 - my - en / 2, 0, 1 - Math.min(1, en)); y.y = sinirla(mx - h2 / 2, 0, 1); return y; });
    sayfa(S.no);
  }
  const boyu = o => (o.tur === 'imza' ? o.en * S.W / o.imza.oran / S.H : (o.boy || 0));

  /* ---------- Katman: karalamalar, yazılar, imzalar ---------- */

  function katman() {
    if (!S.k || !c()) return;
    const s = c();
    $('zKatman').innerHTML = s.karala.map(k => `<div class="karalama${k.kesin ? ' kesin' : ''}" style="left:${k.x * 100}%;top:${k.y * 100}%;width:${k.en * 100}%;height:${k.boy * 100}%"></div>`).join('');
    for (const o of s.ogeler) {
      const d = document.createElement('div');
      d.className = 'oge' + (S.sec === o.kimlik ? ' secili' : ''); d.dataset.k = o.kimlik; d.style.left = o.x * 100 + '%'; d.style.top = o.y * 100 + '%';
      if (o.tur === 'imza') { d.style.width = o.en * 100 + '%'; d.style.height = boyu(o) * 100 + '%'; d.innerHTML = `<img src="${o.imza.url}" alt="İmza" draggable="false"><span class="buyut"></span>`; }
      else {
        const y = document.createElement('div'); y.className = 'yazi'; y.textContent = o.metin; y.style.fontSize = o.boyut * S.W + 'px'; y.style.color = o.renk;
        d.append(y);
      }
      $('zKatman').append(d);
      if (o.tur === 'yazi') { o.en = d.offsetWidth / S.W; o.boy = d.offsetHeight / S.H; }
    }
  }
  function ekCubuk() {
    const o = c() && c().ogeler.find(x => x.kimlik === S.sec), renkli = S.arac === 'kalem' || S.arac === 'yazi' || (o && o.tur === 'yazi');
    const renk = o && o.tur === 'yazi' ? o.renk : S.renk;
    let h = '';
    if (renkli) h += [['#111111', 'Siyah'], ['#1b2a6b', 'Lacivert'], ['#c3272b', 'Kırmızı']].map(([r, a]) => `<button type="button" class="renk" data-is="renk" data-r="${r}" style="--r:${r}" aria-label="${a}" aria-pressed="${r === renk}"></button>`).join('');
    if (o && o.tur === 'yazi') h += '<button type="button" data-is="kucult" aria-label="Yazıyı küçült">A−</button><button type="button" data-is="buyut" aria-label="Yazıyı büyüt">A+</button>';
    if (o && o.tur === 'imza') h += (S.k.adet > 1 ? '<button type="button" data-is="hepsi">Tüm sayfalara</button>' : '') + '<button type="button" data-is="yeni">Yeni imza</button>';
    if (o) h += `<button type="button" data-is="sil" aria-label="Sil">${ikon('sil', 1)}</button>`;
    $('zEk').innerHTML = h; $('zEk').hidden = !h;
  }
  $('zEk').addEventListener('pointerdown', e => e.preventDefault());   // klavye kapanmasın
  $('zEk').addEventListener('click', e => {
    const d = e.target.closest('button'); if (!d) return;
    const o = c().ogeler.find(x => x.kimlik === S.sec), is = d.dataset.is;
    if (is === 'renk') { S.renk = d.dataset.r; if (o && o.tur === 'yazi') { hatirla(); o.renk = S.renk; } }
    else if (!o) return;
    else if (is === 'yeni') { imzaCiz(); return; }
    else {
      hatirla();
      if (is === 'kucult' || is === 'buyut') o.boyut = sinirla(o.boyut * (is === 'buyut' ? 1.15 : 1 / 1.15), 0.01, 0.2);
      if (is === 'sil') { c().ogeler = c().ogeler.filter(x => x !== o); S.sec = null; }
      if (is === 'hepsi') { S.s.forEach((s, i) => { if (i !== S.no - 1 && !s.sil) s.ogeler.push({ ...o, kimlik: 'o' + (++sayac) }); }); S.gecmis = []; bildir('İmza bütün sayfalara aynı yere kondu.'); }
    }
    const yz = document.activeElement && document.activeElement.isContentEditable; katman(); durum(); if (yz && o) yaziOdak(o);
  });

  /* ---------- Yazı ---------- */

  function yaziOdak(o) {
    const d = $('zKatman').querySelector(`[data-k="${o.kimlik}"] .yazi`); if (!d) return;
    d.contentEditable = 'plaintext-only'; if (d.contentEditable !== 'plaintext-only') d.contentEditable = 'true';
    d.focus();
    const r = document.createRange(); r.selectNodeContents(d); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    d.oninput = () => { o.metin = d.innerText.replace(/\n$/, ''); o.en = d.offsetWidth / S.W; o.boy = d.offsetHeight / S.H; };
    d.onblur = () => {
      d.contentEditable = 'false'; window.scrollTo(0, 0);
      if (!o.metin.trim() && c() && c().ogeler.includes(o)) { c().ogeler = c().ogeler.filter(x => x !== o); if (S.sec === o.kimlik) S.sec = null; katman(); durum(); }
    };
  }

  /* ---------- Dokunma: çiz, karala, taşı, yakınlaştır ---------- */

  const masa = $('zMasa'), par = new Map(); let t = null, iki = null, sonTik = { k: '', z: 0 };
  const oran = e => { const r = $('zKagit').getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  masa.addEventListener('pointerdown', e => {
    if (!S.k || e.target.closest('.araclar, .ek-cubuk') || e.button > 0) return;
    if (e.target.isContentEditable) return;
    par.set(e.pointerId, [e.clientX, e.clientY]);
    if (par.size === 2) {   // ikinci parmak: başlayan iş bırakılır, yakınlaştırma başlar
      if (t && t.vazgec) t.vazgec(); t = null; kalemCiz();
      const [a, b] = [...par.values()], r = masa.getBoundingClientRect();
      iki = { u: Math.hypot(a[0] - b[0], a[1] - b[1]), z: S.z, m: [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top], zx: S.zx, zy: S.zy }; return;
    }
    if (par.size > 2) return;
    if (document.activeElement && document.activeElement.isContentEditable) { document.activeElement.blur(); S.sec = null; katman(); durum(); par.clear(); e.preventDefault(); return; }
    const p = oran(e), od = e.target.closest('.oge');
    e.preventDefault(); masa.setPointerCapture(e.pointerId);
    if (od) {
      const o = c().ogeler.find(x => x.kimlik === od.dataset.k), once = { ...o }, buyut = !!e.target.closest('.buyut');
      if (S.arac) aracSec(null);
      S.sec = o.kimlik; katman(); durum();
      let kayit = false; const el = () => $('zKatman').querySelector(`[data-k="${o.kimlik}"]`);
      t = { oynat: q => {
        if (!kayit) { if (Math.hypot((q[0] - p[0]) * S.W, (q[1] - p[1]) * S.H) < 4) return; kayit = true; hatirla(); }
        if (buyut) o.en = sinirla(once.en + q[0] - p[0], 0.05, 1 - o.x);
        else { o.x = sinirla(once.x + q[0] - p[0], 0, Math.max(0, 1 - o.en)); o.y = sinirla(once.y + q[1] - p[1], 0, Math.max(0, 1 - boyu(o))); }
        const d = el(); d.style.left = o.x * 100 + '%'; d.style.top = o.y * 100 + '%'; if (o.tur === 'imza') { d.style.width = o.en * 100 + '%'; d.style.height = boyu(o) * 100 + '%'; }
      }, bitir: () => { if (!kayit && o.tur === 'yazi') { const z = Date.now(); if (sonTik.k === o.kimlik && z - sonTik.z < 400) { hatirla(); yaziOdak(o); } sonTik = { k: o.kimlik, z }; } } };
      return;
    }
    if (S.arac === 'kalem') {
      const z = { renk: S.renk, kal: 0.0042, n: [p] }; hatirla(); c().cizgiler = c().cizgiler.concat(z); kalemCiz();
      t = { oynat: (q, ham) => { for (const x of ham) z.n.push(oran(x)); kalemCiz(); }, bitir: durum, vazgec: () => { c().cizgiler = c().cizgiler.filter(x => x !== z); S.gecmis.pop(); } }; durum();
    } else if (S.arac === 'karala') {
      const k = { x: p[0], y: p[1], en: 0, boy: 0, kesin: false };
      t = { oynat: q => {
        const a = sinirla(q[0], 0, 1), b = sinirla(q[1], 0, 1), x0 = sinirla(p[0], 0, 1), y0 = sinirla(p[1], 0, 1);
        if (!k.en && !k.boy) { hatirla(); c().karala.push(k); katman(); }
        // Yatay çekişte en az bir satır yüksekliği alınır.
        const enAz = Math.min(0.018 * S.W / S.H * 1.4, 1); let h = Math.abs(b - y0), y = Math.min(b, y0);
        if (h < enAz) { y = sinirla((b + y0) / 2 - enAz / 2, 0, 1 - enAz); h = enAz; }
        Object.assign(k, { x: Math.min(a, x0), en: Math.max(1e-4, Math.abs(a - x0)), y, boy: h });
        const d = $('zKatman').querySelectorAll('.karalama')[c().karala.indexOf(k)]; if (d) { d.style.left = k.x * 100 + '%'; d.style.top = k.y * 100 + '%'; d.style.width = k.en * 100 + '%'; d.style.height = k.boy * 100 + '%'; }
      }, bitir: () => {
        if (k.en * S.W < 6) {
          const i = c().karala.indexOf(k); if (i >= 0) { c().karala.splice(i, 1); S.gecmis.pop(); }
          // Dokunuş: henüz silinmemiş karalamayı kaldırır.
          const j = c().karala.findIndex(r => !r.kesin && p[0] >= r.x && p[0] <= r.x + r.en && p[1] >= r.y && p[1] <= r.y + r.boy);
          if (j >= 0) { hatirla(); c().karala.splice(j, 1); }
        }
        katman(); durum();
      }, vazgec: () => { const i = c().karala.indexOf(k); if (i >= 0) { c().karala.splice(i, 1); S.gecmis.pop(); } katman(); durum(); } };
    } else if (S.arac === 'yazi') {
      t = { oynat: () => {}, bitir: () => {
        if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return;
        hatirla();
        const o = { tur: 'yazi', kimlik: 'o' + (++sayac), x: sinirla(p[0], 0, 0.92), y: sinirla(p[1] - 0.012, 0, 0.97), boyut: 0.024, renk: S.renk, metin: '', en: 0.02, boy: 0.02 };
        c().ogeler.push(o); aracSec(null); S.sec = o.kimlik; katman(); durum(); yaziOdak(o);
      } };
    } else {
      if (S.sec) { S.sec = null; katman(); durum(); }
      const b = [e.clientX, e.clientY], zx = S.zx, zy = S.zy; let son = b;
      t = { oynat: (q, ham, ev) => { son = [ev.clientX, ev.clientY]; if (S.z > 1) { S.zx = zx + son[0] - b[0]; S.zy = zy + son[1] - b[1]; donustur(); } },
        bitir: () => { const dx = son[0] - b[0]; if (S.z === 1 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(son[1] - b[1])) sayfa(S.no + (dx < 0 ? 1 : -1)); } };
    }
  });
  masa.addEventListener('pointermove', e => {
    if (!par.has(e.pointerId)) return;
    par.set(e.pointerId, [e.clientX, e.clientY]);
    if (iki && par.size >= 2) {
      const [a, b] = [...par.values()], r = masa.getBoundingClientRect(), m = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
      S.z = sinirla(iki.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / iki.u, 1, 6); const f = S.z / iki.z;
      S.zx = m[0] - (iki.m[0] - iki.zx) * f; S.zy = m[1] - (iki.m[1] - iki.zy) * f; if (S.z === 1) yerlestir(); else donustur(); return;
    }
    if (t) { const h = e.getCoalescedEvents ? e.getCoalescedEvents() : []; t.oynat(oran(e), h.length ? h : [e], e); }
  });
  const kalk = e => {
    if (!par.delete(e.pointerId)) return;
    if (iki) { if (!par.size) iki = null; return; }
    const x = t; t = null; if (x) { if (e.type === 'pointercancel' && x.vazgec) { x.vazgec(); kalemCiz(); } else x.bitir(); }
  };
  masa.addEventListener('pointerup', kalk); masa.addEventListener('pointercancel', kalk);

  function cizgiler(x, W, H, l) {
    x.lineCap = x.lineJoin = 'round';
    for (const z of l) {
      const n = z.n.map(([a, b]) => [a * W, b * H]); x.strokeStyle = x.fillStyle = z.renk; x.lineWidth = z.kal * W;
      x.beginPath();
      if (n.length < 3) { x.arc(n[0][0], n[0][1], x.lineWidth * 0.6, 0, 7); x.fill(); continue; }
      x.moveTo(...n[0]); for (let i = 1; i < n.length - 1; i++) x.quadraticCurveTo(n[i][0], n[i][1], (n[i][0] + n[i + 1][0]) / 2, (n[i][1] + n[i + 1][1]) / 2);
      x.lineTo(...n[n.length - 1]); x.stroke();
    }
  }
  function kalemCiz() { const y = $('zKalem'); if (!c() || !y.width) return; const x = y.getContext('2d'); x.clearRect(0, 0, y.width, y.height); cizgiler(x, y.width, y.height, c().cizgiler); }

  /* ---------- Sayfalar penceresi ---------- */

  $('zSayfa').addEventListener('click', async () => {
    if (!S.k) return;
    const k = S.k;
    panoAc('Sayfalar', `<div class="sayfalar">${S.s.map((s, i) => `<div class="${i + 1 === S.no ? 'simdi' : ''}${s.sil ? ' silindi' : ''}"><button type="button" class="git" data-is="git" data-no="${i + 1}"><canvas></canvas>${i + 1}</button>${S.s.length > 1 ? `<button type="button" class="at" data-is="at" data-no="${i + 1}" aria-label="${s.sil ? 'Sayfayı geri al' : 'Sayfayı sil'}">${ikon(s.sil ? 'geral' : 'sil', 1)}</button>` : ''}</div>`).join('')}</div>`, {
      git: d => { sayfa(+d.dataset.no); },
      at: d => {
        const s = S.s[+d.dataset.no - 1];
        if (!s.sil && S.s.filter(x => !x.sil).length < 2) { bildir('Belgede en az bir sayfa kalmalı.'); return false; }
        s.sil = !s.sil; d.parentElement.classList.toggle('silindi', s.sil); d.innerHTML = ikon(s.sil ? 'geral' : 'sil', 1); d.setAttribute('aria-label', s.sil ? 'Sayfayı geri al' : 'Sayfayı sil'); return false;
      },
    });
    const l = [...$('panoIc').querySelectorAll('canvas')], izle = new IntersectionObserver(async g => {
      for (const o of g) if (o.isIntersecting && !o.target.dataset.v) {
        o.target.dataset.v = 1; const i = l.indexOf(o.target);
        try { const t_ = BD.dondur(await k.ciz(i + 1, 420), S.s[i].don); o.target.width = t_.width; o.target.height = t_.height; o.target.getContext('2d').drawImage(t_, 0, 0); BD.birak(t_); } catch (e) { /* pencere kapandı */ }
      }
    }, { root: $('panoIc'), rootMargin: '200px' });
    l.forEach(x => izle.observe(x)); pano.addEventListener('close', () => { izle.disconnect(); durum(); }, { once: true });
  });

  /* ---------- Kaydetme ---------- */

  $('zKalici').addEventListener('click', async () => {
    const n = bekleyen();
    if (!await sor('Kalıcı silinsin mi?', n + ' yerin altındaki yazı yeni kopyadan tamamen silinir ve siyah görünür. Bu sayfalar görüntüye çevrilir; kalan yazıları seçilemez. Belgenin aslı değişmez.', 'Kalıcı sil', 1)) return;
    S.s.forEach(s => s.karala.forEach(k => { k.kesin = true; })); S.gecmis = [];
    kaydet();
  });
  $('zTamam').addEventListener('click', async () => {
    if (bekleyen()) { $('zKalici').click(); return; }
    if (!degisti()) { bildir('Henüz bir değişiklik yapmadınız.'); return; }
    kaydet();
  });

  async function kaplama(i) {
    const s = S.s[i]; if (!s.ogeler.length && !s.cizgiler.length) return null;
    const o = await S.k.boyut(i + 1), yan = s.don % 2, en = yan ? o.boy : o.en, boy = yan ? o.en : o.boy, W = en >= boy ? 3300 : Math.round(3300 * en / boy), H = Math.round(W * boy / en);
    const t_ = BD.tuval(W, H), x = t_.getContext('2d');
    cizgiler(x, W, H, s.cizgiler);
    for (const g of s.ogeler) {
      if (g.tur === 'imza') { const r = new Image(); r.src = g.imza.url; await r.decode(); x.drawImage(r, g.x * W, g.y * H, g.en * W, g.en * W / g.imza.oran); continue; }
      const f = g.boyut * W; x.font = `${f}px "Times New Roman", Times, serif`; x.fillStyle = g.renk; x.textBaseline = 'alphabetic';
      const m = x.measureText('Ağ'), as = m.fontBoundingBoxAscent || f * 0.89, ds = m.fontBoundingBoxDescent || f * 0.22;
      g.metin.split('\n').forEach((y, j) => x.fillText(y, g.x * W, g.y * H + j * f * 1.25 + (f * 1.25 - as - ds) / 2 + as));
    }
    // Boş kenarlar atılır; dosya gereksiz büyümez.
    const v = new Uint32Array(x.getImageData(0, 0, W, H).data.buffer); let l = W, r = -1, u = H, d = -1;
    for (let y = 0, p = 0; y < H; y++) for (let a = 0; a < W; a++, p++) if (v[p] >>> 24) { if (a < l) l = a; if (a > r) r = a; if (y < u) u = y; d = y; }
    if (r < 0) return null;
    const k = BD.tuval(r - l + 1, d - u + 1); k.getContext('2d').drawImage(t_, -l, -u); BD.birak(t_);
    const png = await BD.tuvalBayt(k, 'image/png'), sonuc_ = { png, x: l / W, y: u / H, en: k.width / W }; BD.birak(k);
    return sonuc_;
  }

  async function kaydet() {
    const b = S.b, resim = b.tur === 'resim' || b.tur === 'tiff';
    const r = await calis('Kaydediliyor', async il => {
      const l = []; for (let i = 0; i < S.s.length; i++) l.push({ don: S.s[i].don, sil: S.s[i].sil, kaplama: S.s[i].sil ? null : await kaplama(i), karala: S.s[i].karala.map(k => [k.x, k.y, k.en, k.boy]) });
      const veri = await BD.duzenUygula(S.bayt, l, il);
      if (!resim) return { veri, uz: '.pdf', tip: BD.MIME.pdf };
      // Fotoğraf ve TIFF kendi biçiminde geri verilir.
      const png = b.tur === 'resim' && /\.png$/i.test(b.ad), k = await BD.kaynakAc({ tur: 'pdf', veri }), s = [];
      try { for (let no = 1; no <= k.adet; no++) { il(no, k.adet); const o = await k.boyut(no), t_ = await k.ciz(no, Math.round(Math.max(o.en, o.boy) / 0.36)); s.push({ veri: await BD.tuvalBayt(t_, png ? 'image/png' : 'image/jpeg', 0.9), en: t_.width, boy: t_.height, dpi: Math.max(t_.width, t_.height) / 11.69 }); BD.birak(t_); } } finally { await k.kapat(); }
      return b.tur === 'tiff' ? { veri: BD.tiffYaz(s), uz: '.tif', tip: BD.MIME.tiff } : { veri: s[0].veri, uz: png ? '.png' : '.jpg', tip: BD.MIME[png ? 'png' : 'jpg'] };
    });
    if (r) sonuc('Kaydedildi', bosAd(adsiz(b.ad).replace(/-duzenli( \d+)?$/, '') + '-duzenli' + r.uz), r, S.imza);
  }

  /* ---------- İmza ---------- */

  function sakli() {
    try { const k = JSON.parse(localStorage.getItem(IMZA) || 'null'); if (k && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(k.url) && k.oran > 0 && k.oran < 100) return { url: k.url, oran: +k.oran }; } catch (e) { /* kayıt yok */ }
    return null;
  }
  let imza = null;
  function imzaKoy() { imza = sakli() || imza; if (imza) yerles(imza); else imzaCiz(); }
  function yerles(m) {
    const eski = c().ogeler.find(o => o.kimlik === S.sec && o.tur === 'imza'); hatirla();
    if (eski) eski.imza = m;
    else { const en = 0.3, h = en * S.W / m.oran / S.H, o = { tur: 'imza', kimlik: 'o' + (++sayac), x: 0.6, y: sinirla(0.66 - h / 2, 0, 1 - h), en, imza: m }; c().ogeler.push(o); S.sec = o.kimlik; }
    katman(); durum();
  }

  const P = { l: [], z: null }, KAL = 2.6, pen = $('imzaPencere'), tv = $('imzaTuval');
  function hat(x, z, o, kx, ky) {
    const n = z.n.map(q => [(q[0] - kx) * o, (q[1] - ky) * o]); x.strokeStyle = x.fillStyle = z.renk; x.lineWidth = KAL * o; x.lineCap = x.lineJoin = 'round'; x.beginPath();
    if (n.length < 2) { x.arc(n[0][0], n[0][1], KAL * o * 0.6, 0, 7); x.fill(); return; }
    x.moveTo(...n[0]); for (let i = 1; i < n.length - 1; i++) x.quadraticCurveTo(n[i][0], n[i][1], (n[i][0] + n[i + 1][0]) / 2, (n[i][1] + n[i + 1][1]) / 2); x.lineTo(...n[n.length - 1]); x.stroke();
  }
  const pOlcek = () => Math.min(3, devicePixelRatio || 1);
  function padCiz() { const x = tv.getContext('2d'); x.clearRect(0, 0, tv.width, tv.height); P.l.forEach(z => hat(x, z, pOlcek(), 0, 0)); $('imzaKullan').disabled = !P.l.length; }
  function imzaCiz() { P.l = []; P.z = null; pen.showModal(); requestAnimationFrame(() => { const r = tv.getBoundingClientRect(); tv.width = tv.clientWidth * pOlcek(); tv.height = tv.clientHeight * pOlcek(); padCiz(); }); }
  const pn = e => { const r = tv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  tv.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); P.z = { id: e.pointerId, renk: document.querySelector('input[name="murekkep"]:checked').value, n: [pn(e)] }; P.l.push(P.z); tv.setPointerCapture(e.pointerId); padCiz(); });
  tv.addEventListener('pointermove', e => { if (!P.z || e.pointerId !== P.z.id) return; const h = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const o of h.length ? h : [e]) { const q = pn(o), s = P.z.n[P.z.n.length - 1]; if (Math.hypot(q[0] - s[0], q[1] - s[1]) >= 0.8) P.z.n.push(q); } padCiz(); });
  ['pointerup', 'pointercancel'].forEach(o => tv.addEventListener(o, () => { P.z = null; }));
  $('imzaTemizle').addEventListener('click', () => { P.l = []; padCiz(); });
  $('imzaKapat').addEventListener('click', () => pen.close());
  pen.addEventListener('click', e => { if (e.target === pen) pen.close(); });
  $('imzaKullan').addEventListener('click', () => {
    const h = P.l.flatMap(z => z.n), b = KAL * 1.5, x0 = Math.min(...h.map(q => q[0])) - b, y0 = Math.min(...h.map(q => q[1])) - b, en = Math.max(8, Math.max(...h.map(q => q[0])) + b - x0), boy = Math.max(8, Math.max(...h.map(q => q[1])) + b - y0);
    const o = Math.min(4, 1400 / Math.max(en, boy)), y = BD.tuval(en * o, boy * o), x = y.getContext('2d'); P.l.forEach(z => hat(x, z, o, x0, y0));
    imza = { url: y.toDataURL('image/png'), oran: en / boy };
    try { if ($('imzaSakla').checked) localStorage.setItem(IMZA, JSON.stringify(imza)); else localStorage.removeItem(IMZA); } catch (e) { bildir('İmza bu cihazda saklanamadı; bu belgede yine de kullanılabilir.'); }
    pen.close(); yerles(imza);
  });
})();
