/* Belge Dönüştür: arayüzün çatısı; açılış, görüntüleme, dönüştürme,
   küçültme ve birleştirme ekranları.

   Açılan belgeler yalnızca bu cihazda, tarayıcının kendi veritabanında durur;
   hiçbir yere gönderilmez. Kırpma ve düzenleme ekranları kendi dosyalarındadır. */

(function () {
  'use strict';
  const BD = window.BD;
  const UY = window.UY = {};
  const $ = id => document.getElementById(id);

  /* ---------- Yardımcılar ---------- */

  const ikon = (ad, k) => `<svg class="ikon${k ? ' ikon-k' : ''}" aria-hidden="true"><use href="#i-${ad}"/></svg>`;
  const kacis = s => BD.xmlKacis(s);
  const bekle = () => new Promise(c => requestAnimationFrame(() => setTimeout(c, 0)));
  const sayiYaz = (n, h) => n.toFixed(h).replace(/[.,]0$/, '').replace('.', ',');
  const boyutYaz = n => (n < 1024 ? n + ' B' : n < 1048576 ? sayiYaz(n / 1024, 0) + ' KB' : sayiYaz(n / 1048576, 1) + ' MB');
  const adsiz = ad => String(ad || '').replace(/\.[a-z0-9]{1,5}$/i, '') || 'belge';
  const adTemiz = (ad, vars) => (String(ad || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 120) || vars);
  const TUR_ET = { docx: 'DOCX', udf: 'UDF', pdf: 'PDF', tiff: 'TIFF', txt: 'TXT', jpg: 'JPEG', png: 'PNG' };
  const altTur = b => (b.tur === 'resim' || b.tur === 'demet' ? (/\.png$/i.test(b.ad) ? 'png' : 'jpg') : b.tur);
  const turYaz = b => TUR_ET[altTur(b)] || 'Belge';

  let bildirimSure = 0;
  // eylem: { yazi, is } verilirse bildirimde bir düğme çıkar (geri alma gibi).
  function bildir(yazi, eylem) {
    clearTimeout(bildirimSure);
    const k = $('bildirim'); k.textContent = yazi; k.classList.toggle('eylemli', !!eylem); k.hidden = false;
    if (eylem) { const d = document.createElement('button'); d.type = 'button'; d.textContent = eylem.yazi; d.onclick = () => { k.hidden = true; eylem.is(); }; k.append(d); }
    bildirimSure = setTimeout(() => { k.hidden = true; }, eylem ? 6000 : 4200);
  }
  function hataMetni(e) {
    if (e && e.kullaniciya) return e.message;
    if (window.console) console.error(e);
    return 'İşlem tamamlanamadı. Dosya bozuk ya da desteklenmeyen bir yapıda olabilir.';
  }
  function gunYaz(t) {
    const g = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return +x; };
    const f = Math.round((g(Date.now()) - g(t)) / 864e5);
    if (f <= 0) return 'bugün';
    if (f === 1) return 'dün';
    if (f < 7) return new Date(t).toLocaleDateString('tr-TR', { weekday: 'long' }).toLocaleLowerCase('tr');
    return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  }

  // Uzun işler sırasında ekranı kilitler; hata olursa bildirir ve null döner.
  async function calis(yazi, is) {
    $('ortuYazi').textContent = yazi; $('ortuAlt').textContent = ''; $('ortu').hidden = false;
    await bekle();
    let son = 0;
    const ilerleme = (n, t) => { if (t > 1 && (Date.now() - son > 80 || n === t)) { son = Date.now(); $('ortuAlt').textContent = n + ' / ' + t; } };
    let kilit = null;
    try { if (navigator.wakeLock) kilit = await navigator.wakeLock.request('screen'); } catch (e) { /* desteklenmiyor */ }
    try { return await is(ilerleme); }
    catch (e) { bildir(hataMetni(e)); return null; }
    finally { $('ortu').hidden = true; if (kilit) kilit.release().catch(() => {}); }
  }

  /* ---------- Alt pencere ---------- */

  const pano = $('pano');
  pano.addEventListener('click', e => { if (e.target === pano) pano.close(); });
  function panoAc(baslik, govde, isler) {
    $('panoIc').innerHTML = `<div class="pano-bas"><h2>${kacis(baslik)}</h2><button type="button" class="yuv-k" data-is="kapat" aria-label="Kapat">${ikon('kapat', 1)}</button></div>` + govde;
    $('panoIc').onclick = e => {
      const d = e.target.closest('[data-is]');
      if (!d) return;
      if (d.dataset.is === 'kapat') { pano.close(); return; }
      const is = isler && isler[d.dataset.is];
      if (is && is(d) !== false) pano.close();
    };
    if (!pano.open) pano.showModal();
    $('panoIc').scrollTop = 0;
  }
  // secenekler: [{ yazi, ikon, is, tehlike, isaret }]
  function menu(baslik, secenekler) {
    const l = secenekler.filter(Boolean), isler = {};
    l.forEach((s, i) => { isler['s' + i] = () => { setTimeout(s.is, 0); }; });
    panoAc(baslik, '<div class="secenekler">' + l.map((s, i) => `<button type="button" data-is="s${i}"${s.tehlike ? ' class="tehlike"' : ''}>${ikon(s.ikon)}<span>${kacis(s.yazi)}</span>${s.isaret ? ikon('tik') : ''}</button>`).join('') + '</div>', isler);
  }
  function sor(baslik, metin, evet, tehlike) {
    return new Promise(c => {
      let y = false;
      panoAc(baslik, `<div class="pano-metin"><p>${kacis(metin)}</p></div><div class="pano-dugmeler"><button type="button" class="cam genis" data-is="evet"${tehlike ? ' style="color:#ffb0b0"' : ''}>${kacis(evet)}</button></div>`, { evet: () => { y = true; } });
      pano.addEventListener('close', () => c(y), { once: true });
    });
  }

  /* ---------- Paylaşma ---------- */

  function indir(blob, ad) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = ad;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // dosyalar: [{ ad, blob, tip }]
  function paylas(dosyalar) {
    const l = dosyalar.map(d => new File([d.blob], d.ad, { type: d.tip || d.blob.type || 'application/octet-stream' }));
    let olur = false;
    try { olur = !!(navigator.canShare && navigator.canShare({ files: l })); } catch (e) { /* desteklenmiyor */ }
    if (!olur) { l.forEach((f, i) => setTimeout(() => indir(f, f.name), i * 250)); return; }
    navigator.share({ files: l }).catch(e => { if (!e || e.name !== 'AbortError') { l.forEach((f, i) => setTimeout(() => indir(f, f.name), i * 250)); bildir('Paylaşım açılamadı; dosya indirildi.'); } });
  }

  /* ---------- Belge deposu ---------- */

  let belgeler = [], secili = null, db = null, sayac = 0;
  const dbSoz = new Promise(c => {
    try {
      const i = indexedDB.open('donustur', 1);
      i.onupgradeneeded = () => i.result.createObjectStore('belgeler', { keyPath: 'kimlik' });
      i.onsuccess = () => { db = i.result; c(); };
      i.onerror = i.onblocked = () => c();
    } catch (e) { c(); }
  });
  const islem = (kip, is) => new Promise((c, r) => { const t = db.transaction('belgeler', kip), s = is(t.objectStore('belgeler')); t.oncomplete = () => c(s && s.result); t.onerror = t.onabort = () => r(t.error); });
  async function yaz(b) {
    if (!db) return;
    try { await islem('readwrite', s => s.put(b)); }
    catch (e) { bildir('Belge bu cihazda saklanamadı; uygulama kapanınca listeden silinir. Yer açmayı deneyin.'); }
  }

  async function onizleme(b, veri) {
    try {
      const k = await BD.kaynakAc({ ad: b.ad, tur: b.tur, veri });
      try {
        const o = await k.boyut(1), t = await k.ciz(1, 900);
        b.sayfa = k.adet; b.en = o.en; b.boy = o.boy;
        b.resim = t.toDataURL('image/jpeg', 0.8); BD.birak(t);
      } finally { await k.kapat(); }
    } catch (e) { if (e && e.kullaniciya && /şifreli/.test(e.message)) b.sifreli = true; b.hata = hataMetni(e); }
  }

  // resimler: [{ veri, tip }] verilirse belge, sayfa sayfa resimlerden oluşan tek bir demettir.
  async function ekle(ad, veri, tur, tip, resimler) {
    const b = { kimlik: Date.now() + '-' + (++sayac), ad, tur, boyut: veri.length, tarih: Date.now(), blob: new Blob([veri], { type: tip || BD.MIME[tur] || 'application/octet-stream' }) };
    if (resimler) {
      b.tur = 'demet'; b.boyut = resimler.reduce((s, r) => s + r.veri.length, 0); b.bloblar = resimler.map(r => new Blob([r.veri], { type: r.tip }));
      const g = { ad, tur: 'resim' }; await onizleme(g, veri); Object.assign(b, { resim: g.resim, en: g.en, boy: g.boy, hata: g.hata, sayfa: resimler.length });
    } else await onizleme(b, veri);
    belgeler.unshift(b); secili = b;
    await yaz(b);
    return b;
  }
  const baytlar = async x => new Uint8Array(await x.arrayBuffer());
  async function veriAl(b) {
    if (b.tur !== 'demet') return { ad: b.ad, tur: b.tur, veri: await baytlar(b.blob) };
    // Resim demeti başka işlemlere tek PDF olarak girer.
    const l = []; for (const x of b.bloblar) l.push({ ad: b.ad, tur: 'resim', veri: await baytlar(x) });
    return { ad: b.ad, tur: 'pdf', veri: (await BD.birlestir(l)).veri };
  }
  // Paylaşılacak dosyalar: demette her sayfa ayrı dosyadır.
  const dosyalari = b => (b.tur !== 'demet' ? [{ ad: b.ad, blob: b.blob }]
    : b.bloblar.map((x, i) => ({ ad: adsiz(b.ad) + '-' + String(i + 1).padStart(String(b.bloblar.length).length, '0') + b.ad.match(/\.[a-z0-9]+$/i)[0], blob: x })));

  const kalici = b => { if (db && !belgeler.includes(b)) islem('readwrite', s => s.delete(b.kimlik)).catch(() => {}); };
  // Belgeyi listeden çıkarır; cihazdaki kaydı, geri alma süresi dolunca silinir. Geri koyan işlevi döndürür.
  function cikar(b, sure) {
    const i = belgeler.indexOf(b); if (i < 0) return () => {};
    belgeler.splice(i, 1);
    if (secili === b) secili = belgeler[Math.min(i, belgeler.length - 1)] || null;
    sergiCiz();
    const z = setTimeout(() => kalici(b), sure || 0);
    return () => { if (belgeler.includes(b)) return; clearTimeout(z); belgeler.splice(Math.min(i, belgeler.length), 0, b); secili = b; yaz(b); sergiCiz(); };
  }
  const sil = b => { cikar(b); };

  /* ---------- Dosya seçme ---------- */

  let secimSonu = null;
  function dosyaIste(sonra) { secimSonu = sonra || null; $('dosyaSec').value = ''; $('dosyaSec').click(); }
  async function dosyalariAl(liste) {
    const l = Array.from(liste || []); if (!l.length) return [];
    const sorun = [], gelen = [];
    await calis('Belge açılıyor', async ilerleme => {
      for (let i = 0; i < l.length; i++) {
        ilerleme(i + 1, l.length);
        const f = l[i];
        try {
          if (f.size > 400 * 1048576) throw new BD.Hata('“' + f.name + '” çok büyük (en çok 400 MB).');
          const d = await BD.dosyaHazirla(f);
          if (d.tur === 'doc') throw new BD.Hata('“' + f.name + '” eski .doc biçiminde. Word’de .docx olarak kaydedip yeniden deneyin.');
          if (!d.tur) throw new BD.Hata('“' + f.name + '” desteklenen bir dosya türü değil.');
          const b = await ekle(d.ad, d.veri, d.tur, f.type);
          if (b.hata) sorun.push(b.hata);
          gelen.push(b);
        } catch (e) { sorun.push(e && e.kullaniciya ? e.message : '“' + f.name + '” okunamadı.'); }
      }
    });
    sergiCiz();
    if (sorun.length) bildir(sorun.join(' '));
    return gelen;
  }
  $('dosyaSec').addEventListener('change', async e => {
    const s = secimSonu; secimSonu = null;
    const g = await dosyalariAl(e.target.files);
    if (g.length && s) s(g);
  });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) { git('giris'); dosyalariAl(e.dataTransfer.files); } });

  /* ---------- Ekranlar ---------- */

  const cikis = {};   // ekrandan çıkarken yapılacaklar
  let ekran = 'giris';
  function git(ad) {
    if (ad === ekran) return;
    const eski = ekran; ekran = ad;
    document.querySelectorAll('.ekran').forEach(e => { e.hidden = e.id !== 'e-' + ad; e.classList.toggle('gir', e.id === 'e-' + ad); });
    if (cikis[eski]) cikis[eski]();
    if (ad === 'giris') sergiCiz();
  }

  /* ====================== AÇILIŞ ====================== */

  const sergi = $('sergi');
  let suzgec = '';
  let yeni = { b: null, yazi: '' };   // az önce üretilen belge: açılışta parlayarak gösterilir
  const gorunen = () => { const a = suzgec.toLocaleLowerCase('tr'); return a ? belgeler.filter(b => b.ad.toLocaleLowerCase('tr').includes(a)) : belgeler; };

  function sergiCiz() {
    const l = gorunen();
    if (!l.includes(secili)) secili = l[0] || null;
    sergi.innerHTML = l.length ? l.map(b => `<button type="button" class="belge" data-k="${b.kimlik}" aria-label="${kacis(b.ad)}"${b === yeni.b ? ' data-yeni' : ''}>${b.resim ? `<img src="${b.resim}" alt="" draggable="false">` : ikon('dosya')}</button>`).join('')
      : `<button type="button" class="belge bos secili" data-k="">${ikon('dosya')}</button>`;
    kunyeYaz();
    const d = secili && sergi.querySelector(`[data-k="${secili.kimlik}"]`);
    if (d) { sergi.style.scrollBehavior = 'auto'; sergi.scrollLeft = d.offsetLeft - (sergi.clientWidth - d.offsetWidth) / 2; sergi.style.scrollBehavior = ''; }
    isaretle();
  }
  function isaretle() { sergi.querySelectorAll('.belge').forEach(d => d.classList.toggle('secili', !secili || d.dataset.k === secili.kimlik)); }
  function kunyeYaz() {
    if (!secili) { $('kAd').textContent = suzgec ? 'Bulunamadı' : 'Belge yok'; $('kBilgi').textContent = suzgec ? '' : 'Word, PDF, UDF, TIFF, JPEG'; return; }
    $('kAd').textContent = adsiz(secili.ad);
    $('kBilgi').textContent = [turYaz(secili), secili.sayfa ? secili.sayfa + ' sayfa' : '', secili.boyut >= 1048576 ? boyutYaz(secili.boyut) : '', secili === yeni.b ? yeni.yazi : gunYaz(secili.tarih)].filter(Boolean).join(', ');
  }
  let kaydirma = 0;
  sergi.addEventListener('scroll', () => {
    cancelAnimationFrame(kaydirma);
    kaydirma = requestAnimationFrame(() => {
      const o = sergi.scrollLeft + sergi.clientWidth / 2; let en = 1e9, y = null;
      sergi.querySelectorAll('.belge').forEach(d => { const f = Math.abs(d.offsetLeft + d.offsetWidth / 2 - o); if (f < en) { en = f; y = d; } });
      const b = y && belgeler.find(x => x.kimlik === y.dataset.k);
      if (b && b !== secili) { secili = b; kunyeYaz(); isaretle(); }
    });
  }, { passive: true });
  /* Yukarı fırlatınca belge kapanır. Yatay kaydırma tarayıcıda kalır (touch-action: pan-x). */
  let at = null, atildi = 0;
  sergi.addEventListener('pointerdown', e => {
    const d = e.target.closest('.belge'); if (!d || !d.dataset.k || at || e.button > 0) return;
    at = { id: e.pointerId, d, x: e.clientX, y: e.clientY, dy: 0, iz: [[e.timeStamp, e.clientY]], tut: false };
  });
  window.addEventListener('pointermove', e => {
    if (!at || e.pointerId !== at.id) return;
    const dx = e.clientX - at.x, dy = e.clientY - at.y;
    if (!at.tut) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) { at = null; return; }
      if (dy > -10 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
      at.tut = true; at.d.classList.add('atiliyor'); try { at.d.setPointerCapture(e.pointerId); } catch (h) { /* gerekmez */ }
    }
    at.dy = dy < 0 ? dy : dy * 0.15; at.iz.push([e.timeStamp, e.clientY]); if (at.iz.length > 6) at.iz.shift();
    at.d.style.transform = `translateY(${at.dy}px) scale(${1 + Math.max(-0.12, at.dy / 2600)})`;
    at.d.style.opacity = String(Math.max(0.25, 0.9 + at.dy / 620));
  });
  const atBitir = e => {
    if (!at || e.pointerId !== at.id) return;
    const a = at; at = null; if (!a.tut) return;
    atildi = Date.now();
    const [t0, y0] = a.iz[0], [t1, y1] = a.iz[a.iz.length - 1], hiz = (y1 - y0) / Math.max(1, t1 - t0);
    a.d.classList.remove('atiliyor');
    if (e.type === 'pointercancel' || !(a.dy < -130 || (a.dy < -35 && hiz < -0.45))) { a.d.style.transform = a.d.style.opacity = ''; return; }
    a.d.style.transform = `translateY(${-innerHeight}px) scale(.8)`; a.d.style.opacity = '0';
    const b = belgeler.find(x => x.kimlik === a.d.dataset.k);
    setTimeout(() => { if (!b) return; const geri = cikar(b, 6500); bildir('Belge kapatıldı', { yazi: 'Geri al', is: geri }); }, 230);
  };
  window.addEventListener('pointerup', atBitir); window.addEventListener('pointercancel', atBitir);
  sergi.addEventListener('click', e => {
    if (Date.now() - atildi < 350) return;
    const d = e.target.closest('.belge'); if (!d) return;
    if (!d.dataset.k) { dosyaIste(); return; }
    if (secili && d.dataset.k === secili.kimlik) gosterAc(secili);
    else d.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
  sergi.addEventListener('keydown', e => {
    if (e.key === 'Delete' && secili) { const geri = cikar(secili, 6500); bildir('Belge kapatıldı', { yazi: 'Geri al', is: geri }); return; }
    const y = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!y) return;
    e.preventDefault(); const l = gorunen(), b = l[l.indexOf(secili) + y];
    if (b) sergi.querySelector(`[data-k="${b.kimlik}"]`).scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });

  // Seçili belgeyle çalışır; belge yoksa önce dosya seçtirir.
  const belgeyle = is => () => {
    const yap = b => { if (b.hata) bildir(b.hata); else is(b); };
    if (secili) yap(secili); else dosyaIste(g => yap(g[g.length - 1]));
  };
  const paylasBelge = b => paylas(dosyalari(b));
  $('gSec').addEventListener('click', () => dosyaIste());
  $('gKirp').addEventListener('click', belgeyle(b => UY.kirpAc(b)));
  $('gDonustur').addEventListener('click', belgeyle(b => donusturAc(b)));
  $('gDuzenle').addEventListener('click', belgeyle(b => UY.duzenAc(b)));
  $('gPaylas').addEventListener('click', () => { if (secili) paylasBelge(secili); else dosyaIste(); });

  const aramaAc = acik => { $('gAramaKutu').hidden = !acik; $('gAra').querySelector('use').setAttribute('href', acik ? '#i-kapat' : '#i-ara'); $('gAra').setAttribute('aria-label', acik ? 'Aramayı kapat' : 'Belgelerde ara'); if (acik) $('gArama').focus(); else { $('gArama').value = ''; suzgec = ''; sergiCiz(); } };
  $('gAra').addEventListener('click', () => aramaAc($('gAramaKutu').hidden));
  $('gArama').addEventListener('input', e => { suzgec = e.target.value.trim(); sergiCiz(); });
  $('gArama').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

  $('gMenu').addEventListener('click', () => {
    const b = secili;
    menu(b ? adsiz(b.ad) : 'İşlemler', [
      { yazi: 'Boyutu küçült', ikon: 'kucult', is: belgeyle(kucultAc) },
      { yazi: 'Birleştir', ikon: 'birlestir', is: () => birlestirAc(b) },
      { yazi: 'İmzala', ikon: 'imza', is: belgeyle(x => UY.duzenAc(x, 'imza')) },
      b && { yazi: 'Adını değiştir', ikon: 'ad', is: () => adDegistir(b) },
      b && { yazi: 'Listeden sil', ikon: 'sil', tehlike: 1, is: async () => { if (await sor('Listeden silinsin mi?', '“' + b.ad + '” uygulamadan silinir. Dosyalar’da ya da başka yerde kopyası varsa o kalır.', 'Sil', 1)) sil(b); } },
      { yazi: 'Hakkında', ikon: 'bilgi', is: bilgi },
    ]);
  });

  function adDegistir(b) {
    const uz = (b.ad.match(/\.[a-z0-9]{1,5}$/i) || [''])[0];
    panoAc('Adını değiştir', `<input type="text" id="yeniAd" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><div class="pano-dugmeler"><button type="button" class="cam genis" data-is="tamam">Kaydet</button></div>`, {
      tamam: () => { b.ad = adTemiz($('yeniAd').value, adsiz(b.ad)) + uz; yaz(b); kunyeYaz(); },
    });
    $('yeniAd').value = adsiz(b.ad); $('yeniAd').focus();
    $('yeniAd').onkeydown = e => { if (e.key === 'Enter') $('panoIc').querySelector('[data-is="tamam"]').click(); };
  }

  const IMZA = 'donustur.imza';
  function bilgi() {
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const kurulu = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    const toplam = belgeler.reduce((s, b) => s + b.boyut, 0);
    let imza = null; try { imza = localStorage.getItem(IMZA); } catch (e) { /* yok */ }
    panoAc('Belge Dönüştür', `<div class="pano-metin">
      ${kurulu ? '' : `<p><b>Kurulum.</b> ${ios ? 'Safari’de Paylaş düğmesine, ardından “Ana Ekrana Ekle”ye dokunun.' : 'Tarayıcı menüsünden uygulama olarak yükleyin.'}</p>`}
      <p><b>Gizlilik.</b> Belgeler bu cihazda işlenir ve bu cihazda saklanır; hiçbir yere gönderilmez. Listede ${belgeler.length} belge var (${boyutYaz(toplam)}). Uygulama silinirse liste de silinir; sonuçları Paylaş ile Dosyalar’a kaydedin.</p>
      <p><b>Kırpma ve karalama.</b> Yazılı PDF’te kırpılan kenar gizlenir, dosyadan silinmez. Bir bilgiyi kalıcı olarak silmek için Düzenle’deki karalama aracını kullanın.</p>
      <p><b>E-imza.</b> Elektronik imzalı belgenin kırpılmış, düzenlenmiş, dönüştürülmüş ya da küçültülmüş kopyasında imza geçerli olmaz. Belgenin aslı değişmez.</p>
      <p><b>Word ve UDF.</b> Kırpma ve düzenleme sonucu PDF olur. Metin kutusu ve çok sütunlu sayfa gibi karmaşık düzenler sadeleşir.</p></div>
      <div class="pano-dugmeler">${imza ? '<button type="button" class="cam genis" data-is="imza">Saklanan imzayı sil</button>' : ''}${belgeler.length ? '<button type="button" class="cam genis" data-is="hepsi" style="color:#ffb0b0">Bütün belgeleri sil</button>' : ''}</div>`, {
      imza: () => { try { localStorage.removeItem(IMZA); } catch (e) { /* yok */ } bildir('Saklanan imza silindi.'); },
      hepsi: () => { setTimeout(async () => {
        if (!await sor('Bütün belgeler silinsin mi?', belgeler.length + ' belge uygulamadan silinir. Dosyalar’a kaydetmediğiniz sonuçlar geri gelmez.', 'Hepsini sil', 1)) return;
        belgeler = []; secili = null; yeni.b = null;
        if (db) { try { await islem('readwrite', s => s.clear()); } catch (e) { /* önemsiz */ } }
        sergiCiz();
      }, 0); },
    });
  }

  /* ---------- Sonuç ---------- */

  // Üretilen dosyayı listeye ekler, açılışa döner ve paylaşma penceresini açar.
  // eski: yerini yeni belgeye bırakan belge (saklanmayacaksa).
  async function sonuc(baslik, ad, r, not, eski) {
    const b = await ekle(ad, r.veri, r.uz === '.jpg' || r.uz === '.png' ? 'resim' : r.uz === '.tif' ? 'tiff' : r.uz.slice(1), r.tip, r.resimler);
    yeni = { b, yazi: 'şimdi ' + baslik.toLocaleLowerCase('tr') };
    suzgec = ''; aramaAc(false);
    let geri = null;
    if (eski) { geri = cikar(eski, 36e5); pano.addEventListener('close', () => setTimeout(() => kalici(eski), 1500), { once: true }); }
    secili = b; git('giris'); sergiCiz();
    sonucPano(baslik, b, (eski ? turYaz(eski) + ' → ' : '') + turYaz(b) + ', ' + (b.sayfa || 1) + ' sayfa, ' + boyutYaz(b.boyut), not, geri && { yazi: 'Aslını geri getir', is: () => { geri(); secili = b; sergiCiz(); bildir('Belgenin aslı listeye geri kondu.'); } });
    return b;
  }
  function sonucPano(baslik, b, satir, not, ek) {
    panoAc(baslik, `<div class="sonuc"><div class="sonuc-belge">${b.resim ? `<img src="${b.resim}" alt="">` : ikon('dosya')}<b class="etiket" data-b="${altTur(b)}">${turYaz(b)}</b></div><b class="sonuc-ad">${kacis(b.ad)}</b><span>${kacis(satir)}</span></div>` +
      (not ? `<div class="pano-metin"><p>${kacis(not)}</p></div>` : '') +
      `<div class="pano-dugmeler"><button type="button" class="cam genis ana" data-is="paylas">${ikon('paylas')}Paylaş</button>${ek ? `<button type="button" class="cam genis" data-is="ek">${kacis(ek.yazi)}</button>` : ''}<button type="button" class="yalin" data-is="kapat">Tamam</button></div>`,
      { paylas: () => { paylasBelge(b); return false; }, ek: () => { setTimeout(ek.is, 0); } });
  }
  // Aynı adda belge varsa sonuna sayı ekler.
  function bosAd(ad) {
    const u = (ad.match(/\.[a-z0-9]{1,5}$/i) || [''])[0], k = ad.slice(0, ad.length - u.length); let y = ad, n = 2;
    while (belgeler.some(b => b.ad === y)) y = k + ' ' + (n++) + u;
    return y;
  }
  const imzaUyari = async d => (await BD.imzaliMi(d) ? 'Belgenin aslındaki elektronik imza bu yeni kopyada geçerli değildir.' : '');

  /* ====================== GÖRÜNTÜLE ====================== */

  const S = { k: null, b: null, olcek: 1, izle: null };
  async function gosterAc(b) {
    if (b.hata) { bildir(b.hata); return; }
    const k = await calis('Belge açılıyor', async () => BD.kaynakAc(await veriAl(b)));
    if (!k) return;
    S.k = k; S.b = b; S.olcek = 1;
    git('goster');
    $('okumaIc').style.width = ''; $('okuma').scrollTop = 0;
    $('sSayfa').textContent = 'Sayfa 1 / ' + k.adet;
    const ilk = await k.boyut(1);
    $('okumaIc').innerHTML = Array.from({ length: k.adet }, (_, i) => `<div class="okuma-sayfa" data-no="${i + 1}" style="aspect-ratio:${ilk.en}/${ilk.boy}"></div>`).join('');
    const gor = new Map();
    S.izle = new IntersectionObserver(l => {
      for (const o of l) {
        const d = o.target;
        gor.set(d, o.isIntersecting);
        if (o.isIntersecting) sayfaDoldur(d); else if (d.firstChild) { BD.birak(d.firstChild); d.innerHTML = ''; d.dataset.en = ''; }
      }
    }, { root: $('okuma'), rootMargin: '900px 200%' });
    $('okumaIc').querySelectorAll('.okuma-sayfa').forEach(d => S.izle.observe(d));
  }
  async function sayfaDoldur(d) {
    const k = S.k, no = +d.dataset.no;
    if (!k || d.dataset.cizim) return;
    const en = Math.min(3200, d.clientWidth * Math.min(3, devicePixelRatio || 1));
    if (d.dataset.en && +d.dataset.en >= en * 0.9) return;
    d.dataset.cizim = 1;
    try {
      const o = await k.boyut(no); if (S.k !== k) return;
      d.style.aspectRatio = o.en + '/' + o.boy;
      const t = await k.ciz(no, en * Math.max(1, o.boy / o.en));
      if (S.k !== k) { BD.birak(t); return; }
      if (d.firstChild) BD.birak(d.firstChild);
      d.replaceChildren(t); d.dataset.en = en;
    } catch (e) { if (S.k === k) bildir('Sayfa ' + no + ' görüntülenemedi.'); }
    finally { d.dataset.cizim = ''; }
  }
  $('okuma').addEventListener('scroll', () => {
    if (!S.k) return;
    const r = $('okuma').getBoundingClientRect(), y = r.top + r.height * 0.45; let no = 1;
    for (const d of $('okumaIc').children) { if (d.getBoundingClientRect().top > y) break; no = +d.dataset.no; }
    $('sSayfa').textContent = 'Sayfa ' + no + ' / ' + S.k.adet;
  }, { passive: true });
  // İki parmakla ve çift dokunuşla yakınlaştırma
  function yakinlas(olcek, cx, cy) {
    const a = $('okuma'), r = a.getBoundingClientRect(), ic = $('okumaIc'), x = cx - r.left, y = cy - r.top;
    const ust = parseFloat(getComputedStyle(a).paddingTop);
    olcek = Math.max(1, Math.min(5, olcek)); const f = olcek / S.olcek; if (f === 1) return;
    const sx = (a.scrollLeft + x) * f - x, sy = (a.scrollTop + y - ust) * f - y + ust;
    S.olcek = olcek; ic.style.width = olcek * 100 + '%';
    a.scrollLeft = sx; a.scrollTop = sy;
    clearTimeout(yakinlas.s);
    yakinlas.s = setTimeout(() => ic.querySelectorAll('.okuma-sayfa').forEach(d => { if (d.firstChild) sayfaDoldur(d); }), 260);
  }
  let cimdik = null, sonDokunus = 0;
  const ara2 = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  $('okuma').addEventListener('touchstart', e => { if (e.touches.length === 2) cimdik = { u: ara2(e.touches), o: S.olcek }; }, { passive: true });
  $('okuma').addEventListener('touchmove', e => {
    if (!cimdik || e.touches.length !== 2) return;
    e.preventDefault(); const t = e.touches;
    yakinlas(cimdik.o * ara2(t) / cimdik.u, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
  }, { passive: false });
  $('okuma').addEventListener('touchend', e => { if (e.touches.length < 2) cimdik = null; });
  $('okuma').addEventListener('click', e => { const s = Date.now(); if (s - sonDokunus < 320) { yakinlas(S.olcek > 1.2 ? 1 : 2.4, e.clientX, e.clientY); sonDokunus = 0; } else sonDokunus = s; });
  cikis.goster = () => { if (S.izle) S.izle.disconnect(); $('okumaIc').querySelectorAll('canvas').forEach(BD.birak); $('okumaIc').innerHTML = ''; if (S.k) S.k.kapat(); S.k = null; };
  $('sGeri').addEventListener('click', () => git('giris'));
  $('sMenu').addEventListener('click', () => { const b = S.b; menu(adsiz(b.ad), [
    { yazi: 'Kırp', ikon: 'kirp', is: () => UY.kirpAc(b) }, { yazi: 'Dönüştür', ikon: 'don', is: () => donusturAc(b) }, { yazi: 'Düzenle', ikon: 'kalem', is: () => UY.duzenAc(b) },
    { yazi: 'İmzala', ikon: 'imza', is: () => UY.duzenAc(b, 'imza') }, { yazi: 'Boyutu küçült', ikon: 'kucult', is: () => kucultAc(b) }, { yazi: 'Paylaş', ikon: 'paylas', is: () => paylasBelge(b) }]); });

  /* ---------- Seçim tekeri ---------- */

  function teker(el, degisti) {
    let deger = null, kare = 0;
    const H = 40, dugmeler = () => [...el.children];
    const sec = d => { if (!d) return; dugmeler().forEach(x => x.setAttribute('aria-selected', String(x === d))); if (d.dataset.d !== deger) { deger = d.dataset.d; degisti(deger); } };
    el.addEventListener('scroll', () => { cancelAnimationFrame(kare); kare = requestAnimationFrame(() => { const l = dugmeler(); sec(l[Math.max(0, Math.min(l.length - 1, Math.round(el.scrollTop / H)))]); }); }, { passive: true });
    el.addEventListener('click', e => { const d = e.target.closest('button'); if (d) el.scrollTo({ top: dugmeler().indexOf(d) * H, behavior: 'smooth' }); });
    el.addEventListener('keydown', e => { const y = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (y) { e.preventDefault(); el.scrollTo({ top: Math.round(el.scrollTop / H + y) * H }); } });
    return {
      kur(liste, ilk) {
        deger = null;
        el.innerHTML = liste.map(([d, y]) => `<button type="button" role="option" tabindex="-1" data-d="${d}">${y}</button>`).join('');
        const i = Math.max(0, liste.findIndex(x => String(x[0]) === String(ilk)));
        el.scrollTop = i * H; sec(dugmeler()[i]);
      },
      get deger() { return deger; },
    };
  }
  async function kartCiz(tuval, b) {
    const c = tuval.getContext('2d'); tuval.width = 420; tuval.height = 594;
    c.fillStyle = '#f5f3ee'; c.fillRect(0, 0, 420, 594);
    if (!b.resim) return;
    const r = new Image(); r.src = b.resim;
    try { await r.decode(); } catch (e) { return; }
    const o = Math.max(420 / r.naturalWidth, 594 / r.naturalHeight); c.imageSmoothingQuality = 'high'; c.drawImage(r, (420 - r.naturalWidth * o) / 2, 0, r.naturalWidth * o, r.naturalHeight * o);
  }

  /* ====================== DÖNÜŞTÜR ====================== */

  const D = { b: null, goruntu: false };
  const dTeker = teker($('dTeker'), h => { $('dSonraEt').textContent = BD.HEDEF_ADI[h]; $('dSonraEt').dataset.b = h; });
  function donusturAc(b) {
    if (b !== D.b) D.goruntu = false;
    D.b = b; git('donustur');
    $('dAd').textContent = adsiz(b.ad); $('dOnceEt').textContent = turYaz(b); $('dOnceEt').dataset.b = altTur(b); $('dSakla').checked = false;
    kartCiz($('dOnce'), b); kartCiz($('dSonra'), b);
    const l = ['jpg', 'udf', 'pdf', 'docx', 'tiff', 'png'].filter(h => (BD.HEDEFLER[b.tur] || []).includes(h) && h !== altTur(b));
    dTeker.kur(l.map(h => [h, BD.HEDEF_ADI[h]]), l.includes('pdf') ? 'pdf' : 'docx');
  }
  $('dGeri').addEventListener('click', () => git('giris'));
  $('dMenu').addEventListener('click', () => { const b = D.b; menu('Seçenekler', [
    b.tur === 'pdf' && { yazi: 'Word ve UDF’ye sayfa görüntüsü olarak aktar', ikon: 'dosya', isaret: D.goruntu, is: () => { D.goruntu = !D.goruntu; bildir(D.goruntu ? 'Sayfalar olduğu gibi resim olarak aktarılacak; yazı düzenlenemez.' : 'Yazı, düzenlenebilir metin olarak aktarılacak.'); } },
    { yazi: 'Boyutu küçült', ikon: 'kucult', is: () => kucultAc(b) }, { yazi: 'Belgeyi göster', ikon: 'goz', is: () => gosterAc(b) }]); });
  $('dBasla').addEventListener('click', async () => {
    const b = D.b, h = dTeker.deger, sakla = $('dSakla').checked;
    const r = await calis('Dönüştürülüyor', async il => { const d = await veriAl(b); const x = d.tur === h ? { ad: BD.adDegistir(b.ad, '.pdf'), veri: d.veri, tip: BD.MIME.pdf, bilgi: '' } : await BD.cevir(d, h, { pdfMod: D.goruntu ? 'goruntu' : 'metin' }, il); x.imza = await imzaUyari(d); return x; });
    if (!r) return;
    const not = [r.bilgi, r.imza].filter(Boolean).join(' ');
    const uz = BD.UZANTI[h], ad = r.ad || BD.adDegistir(b.ad, uz);
    await sonuc('Dönüştürüldü', bosAd(ad), { veri: r.dosyalar ? r.dosyalar[0].veri : r.veri, uz, tip: r.tip, resimler: r.dosyalar }, not, sakla ? null : b);
  });

  /* ====================== BOYUTU KÜÇÜLT ====================== */

  const C = { b: null };
  const cTeker = teker($('cTeker'), v => { $('cSonra').textContent = boyutYaz(+v); });
  function kucultAc(b) {
    C.b = b; git('kucult');
    $('cAd').textContent = adsiz(b.ad); $('cOnce').textContent = boyutYaz(b.boyut); $('cSakla').checked = true;
    const MB = 1048576, l = [0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200].map(x => x * MB).filter(x => x < b.boyut * 0.95);
    if (!l.length) l.push(Math.max(20480, Math.round(b.boyut / 2 / 1024) * 1024));
    // Başlangıç: 10 MB'ın üstündeki belgede 10 MB, küçüklerde yaklaşık üçte biri
    const ilk = b.boyut > 10.6 * MB ? 10 * MB : l.reduce((a, x) => (Math.abs(x - b.boyut / 3) < Math.abs(a - b.boyut / 3) ? x : a));
    cTeker.kur(l.map(x => [x, boyutYaz(x)]), ilk);
  }
  $('cGeri').addEventListener('click', () => git('giris'));
  async function kucult(b, hedef, goruntu, sakla) {
    const r = await calis('Küçültülüyor', async il => { const d = await veriAl(b); const x = await BD.kucult(d, hedef, { goruntu }, il); x.imza = await imzaUyari(d); return x; });
    if (!r) return;
    const yaz_ = boyutYaz(b.boyut) + ' → ' + boyutYaz(r.veri.length);
    const daha = r.goruntuOlur && { yazi: 'Sayfaları görüntüye çevirip küçült', is: () => kucult(b, hedef, true, sakla) };
    const kazandi = r.veri.length < b.boyut * 0.98;
    if (!kazandi) {
      sonucPano('Küçültülemedi', b, turYaz(b) + ', ' + boyutYaz(b.boyut), 'Belge zaten sıkışık; içinde küçültülecek resim bulunamadı.' + (daha ? ' ' : '') + (daha ? 'Sayfaları görüntüye çevirmek küçültebilir; ancak yazılar seçilemez ve aranamaz olur.' : ''), daha);
      return;
    }
    const n = [r.tuttu ? '' : 'Seçtiğiniz boyuta inilemedi; ulaşılabilen en küçük hali bu.', daha ? 'Sayfalar görüntüye çevrilirse daha da küçülebilir; ancak yazılar seçilemez ve aranamaz olur.' : '', goruntu ? 'Sayfalar görüntüye çevrildi; yazılar seçilemez.' : '', r.imza].filter(Boolean).join(' ');
    const y = await sonuc('Küçültüldü', bosAd(adsiz(b.ad).replace(/-kucuk( \d+)?$/, '') + '-kucuk' + r.uz), r, '');
    if (!sakla && !daha) { await sil(b); secili = y; sergiCiz(); }
    sonucPano('Küçültüldü', y, yaz_, n, daha);
  }
  $('cBasla').addEventListener('click', () => kucult(C.b, +cTeker.deger, false, $('cSakla').checked));

  /* ====================== BİRLEŞTİR ====================== */

  let B = [];
  function birlestirAc(b) {
    B = b && !b.hata ? [b] : [];
    git('birlestir'); $('bAd').value = b ? adsiz(b.ad) + '-birlesik' : 'birlesik'; bCiz();
    if (!B.length) belgeEkle();
  }
  function bCiz() {
    $('bListe').innerHTML = B.map((b, i) => `<li class="cam" data-i="${i}">${b.resim ? `<img src="${b.resim}" alt="" draggable="false">` : '<span class="yer"></span>'}<div><b>${kacis(adsiz(b.ad))}</b><small>${turYaz(b)}, ${b.sayfa || 1} sayfa</small></div>` +
      `<button type="button" data-is="cikar" aria-label="Çıkar">${ikon('kapat', 1)}</button><button type="button" class="tut" data-is="tut" aria-label="Sırasını değiştir (ok tuşları ya da sürükleme)">${ikon('tut')}</button></li>`).join('');
    $('bBasla').disabled = B.length < 2;
    $('bBasla').lastElementChild.textContent = B.length < 2 ? 'En az iki belge seçin' : 'Birleştir (' + B.reduce((s, b) => s + (b.sayfa || 1), 0) + ' sayfa)';
  }
  function belgeEkle() {
    const l = belgeler.filter(b => !B.includes(b) && !b.hata);
    const ekleYeni = () => dosyaIste(g => { B.push(...g.slice().reverse().filter(b => !b.hata).reverse()); bCiz(); });
    if (!l.length) { ekleYeni(); return; }
    const isler = { yeni: () => { ekleYeni(); } };
    l.forEach((b, i) => { isler['b' + i] = () => { B.push(b); bCiz(); }; });
    panoAc('Belge ekle', `<div class="pano-dugmeler" style="margin-bottom:10px"><button type="button" class="cam genis" data-is="yeni">${ikon('arti')}Dosya Seç</button></div><div class="secenekler bul-liste">${l.map((b, i) => `<button type="button" data-is="b${i}">${ikon('dosya')}<span>${kacis(b.ad)}</span></button>`).join('')}</div>`, isler);
  }
  $('bEkle').addEventListener('click', belgeEkle);
  $('bGeri').addEventListener('click', () => git('giris'));
  $('bListe').addEventListener('click', e => { const d = e.target.closest('[data-is="cikar"]'); if (d) { B.splice(+d.closest('li').dataset.i, 1); bCiz(); } });
  $('bListe').addEventListener('keydown', e => {
    const d = e.target.closest('.tut'), y = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d || !y) return;
    e.preventDefault(); const i = +d.closest('li').dataset.i, j = i + y; if (j < 0 || j >= B.length) return;
    B.splice(j, 0, B.splice(i, 1)[0]); bCiz(); $('bListe').children[j].querySelector('.tut').focus();
  });
  let sur = null;
  $('bListe').addEventListener('pointerdown', e => {
    const d = e.target.closest('.tut'); if (!d) return;
    const li = d.closest('li'), l = [...$('bListe').children]; e.preventDefault();
    sur = { li, id: e.pointerId, y0: e.clientY, i: l.indexOf(li), j: l.indexOf(li), adim: li.offsetHeight + 11, l };
    li.classList.add('tasiniyor'); d.setPointerCapture(e.pointerId);
  });
  $('bListe').addEventListener('pointermove', e => {
    if (!sur || e.pointerId !== sur.id) return;
    const dy = e.clientY - sur.y0; sur.li.style.transform = `translateY(${dy}px)`;
    sur.j = Math.max(0, Math.min(sur.l.length - 1, sur.i + Math.round(dy / sur.adim)));
    sur.l.forEach((x, n) => { if (x !== sur.li) { x.style.transition = 'transform .18s'; x.style.transform = n > sur.i && n <= sur.j ? `translateY(${-sur.adim}px)` : n < sur.i && n >= sur.j ? `translateY(${sur.adim}px)` : ''; } });
  });
  const surBitir = e => { if (!sur || e.pointerId !== sur.id) return; B.splice(sur.j, 0, B.splice(sur.i, 1)[0]); sur = null; bCiz(); };
  $('bListe').addEventListener('pointerup', surBitir); $('bListe').addEventListener('pointercancel', surBitir);
  $('bBasla').addEventListener('click', async () => {
    const r = await calis('Birleştiriliyor', async il => { const l = []; for (const b of B) l.push(await veriAl(b)); const x = await BD.birlestir(l, il); for (const d of l) if (await BD.imzaliMi(d)) x.imza = 1; return x; });
    if (r) sonuc('Birleştirildi', bosAd(adTemiz($('bAd').value.replace(/\.pdf$/i, ''), 'birlesik') + '.pdf'), { veri: r.veri, uz: '.pdf', tip: BD.MIME.pdf }, r.imza ? 'Belgelerin aslındaki elektronik imzalar bu yeni dosyada geçerli değildir.' : '');
  });

  /* ---------- Diğer ekranlara açılanlar ---------- */

  Object.assign(UY, { $, ikon, kacis, bildir, calis, menu, panoAc, sor, git, cikis, veriAl, sonuc, bosAd, adsiz, imzaUyari, IMZA, pano });

  /* ---------- Başlangıç ---------- */

  sergiCiz();
  dbSoz.then(async () => {
    if (!db) return;
    try { const l = await islem('readonly', s => s.getAll()); belgeler = belgeler.concat(l.sort((a, b) => b.tarih - a.tarih)); } catch (e) { /* liste boş açılır */ }
    sergiCiz();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  });
  window.addEventListener('resize', () => { if (ekran === 'giris') sergiCiz(); });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
