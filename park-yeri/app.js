/* Park Yeri: aracın bırakıldığı yeri saklar; dönüşte uzaklığı, yönü ve haritayı gösterir.
   Kayıtlar yalnızca bu cihazda, tarayıcının deposunda durur. Konum cihazdan
   yalnızca yol tarifi alındığında, paylaşıldığında ya da harita açıldığında
   (harita karoları OpenStreetMap'ten istenirken) çıkar.

   Otomatik kayıt: web uygulaması kapalıyken konum alamaz. Bu yüzden konumu
   araçtan inildiğinde iPhone'un Kestirmeler uygulaması bir dosyaya yazar;
   buradan "Park Getir" kestirmesi çalıştırılır ve sonuç panodan okunur. */

(() => {
  'use strict';

  const SURUM = '2.0';
  const YETERLI_HASSASIYET = 10;   // metre; bu kadar net konum gelince beklemeden kaydedilir
  const EN_UZUN_BEKLEME = 8000;    // ms; konum geldiyse en çok bu kadar netleşmesi beklenir
  const VAZGECME_SURESI = 20000;   // ms; hiç konum gelmezse
  const GECMIS_SINIRI = 20;
  const GETIR = 'shortcuts://run-shortcut?name=' + encodeURIComponent('Park Getir');

  const $ = (s, k) => (k || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ikon = ad => `<svg class="ikon" aria-hidden="true"><use href="#i-${ad}"/></svg>`;

  /* ---------- Depo (IndexedDB) ---------- */

  let db = null;

  function dbAc() {
    return new Promise((coz, red) => {
      const i = indexedDB.open('park-yeri', 1);
      i.onupgradeneeded = () => {
        if (!i.result.objectStoreNames.contains('kayit')) i.result.createObjectStore('kayit');
      };
      i.onsuccess = () => coz(i.result);
      i.onerror = () => red(i.error);
    });
  }
  function islem(kip, is) {
    return new Promise((coz, red) => {
      const t = db.transaction('kayit', kip);
      let sonuc;
      t.oncomplete = () => coz(sonuc);
      t.onerror = t.onabort = () => red(t.error || new Error('Depo işlemi yarıda kaldı'));
      const r = is(t.objectStore('kayit'));
      if (r) r.onsuccess = () => { sonuc = r.result; };
    });
  }
  const oku = ad => islem('readonly', d => d.get(ad));
  const yaz = (ad, deger) => islem('readwrite', d => { d.put(deger, ad); });
  const kayitYaz = () => yaz('simdi', kayit);
  // Etkin kayıt ile geçmiş tek işlemde yazılır; biri yazılıp öteki yarıda kalmaz.
  const hepsiniYaz = (k, g) => islem('readwrite', d => { if (k) d.put(k, 'simdi'); else d.delete('simdi'); d.put(g, 'gecmis'); });

  /* ---------- Durum ---------- */

  let kayit = null;        // { lat, lon, dogruluk, zaman, zamanBelirsiz, oto, not, foto, fotoTur }; konum yoksa lat ve lon null
  let gecmis = [];         // eski kayıtlar, en yenisi başta
  let ayar = { harita: false, oto: false };
  let durum = 'bos';       // 'bos' | 'araniyor' | 'bulunamadi' | 'kayitli'
  let arama = null;        // { izle, sayac, basla, enIyi, ekle }
  let aramaHata = '';      // 'izin' | 'bulunamadi' | 'desteksiz'
  let simdi = null;        // son bilinen konum { lat, lon, dogruluk }
  let izleyici = null;
  let konumIzniYok = false;
  let pusula = null;       // cihazın baktığı yön (derece); pusula kapalıysa null
  let pusulaDinleniyor = false, kareBekliyor = false;
  let okAci = 0, halkaAci = 0;
  let fotoUrl = '';
  let notSayac = 0;

  const konumVar = () => !!kayit && typeof kayit.lat === 'number' && typeof kayit.lon === 'number';

  /* ---------- Hesap ve biçim ---------- */

  const RAD = Math.PI / 180;

  function uzaklikHesapla(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  // a noktasından b noktasına bakış yönü; 0 kuzey, 90 doğu.
  function yonHesapla(a, b) {
    const dLon = (b.lon - a.lon) * RAD;
    const y = Math.sin(dLon) * Math.cos(b.lat * RAD);
    const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(dLon);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  const YONLER = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
  const yonAdi = derece => YONLER[Math.round(derece / 45) % 8];

  function uzaklikYaz(m) {
    if (m < 100) return Math.round(m) + ' m';
    if (m < 1000) return Math.round(m / 10) * 10 + ' m';
    return (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
  }
  const iki = s => String(s).padStart(2, '0');
  const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  function saatYaz(ms) {
    const d = new Date(ms), bugun = new Date();
    const gun = t => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    const fark = Math.round((gun(bugun) - gun(d)) / 864e5);
    const s = iki(d.getHours()) + ':' + iki(d.getMinutes());
    if (fark === 0) return { gun: 'Bugün', saat: s };
    if (fark === 1) return { gun: 'Dün', saat: s };
    return { gun: d.getDate() + ' ' + AYLAR[d.getMonth()], saat: s };
  }
  function gecenYaz(ms) {
    const dk = Math.floor(Math.max(0, ms) / 60000);
    if (dk < 1) return 'az önce';
    if (dk < 60) return dk + ' dk';
    const sa = Math.floor(dk / 60);
    if (sa < 24) return sa + ' sa ' + (dk % 60) + ' dk';
    return Math.floor(sa / 24) + ' gün ' + (sa % 24) + ' sa';
  }

  const yurumeYaz = m => { const dk = Math.max(1, Math.round(m * 1.3 / 80)); return m > 5000 ? '' : `yaklaşık ${dk} dk yürüme`; };

  const appleCihaz = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  function haritaBaglantisi(tarif) {
    const k = kayit.lat.toFixed(6) + ',' + kayit.lon.toFixed(6);
    if (appleCihaz) return tarif ? `https://maps.apple.com/?daddr=${k}&dirflg=w` : `https://maps.apple.com/?ll=${k}&q=${encodeURIComponent('Park yeri')}`;
    return tarif ? `https://www.google.com/maps/dir/?api=1&destination=${k}&travelmode=walking` : `https://www.google.com/maps/search/?api=1&query=${k}`;
  }

  /* ---------- Bildirim ve pencereler ---------- */

  const bildirimKutu = $('#bildirim');
  let bildirimSayac = 0;
  // Açık pencere öteki her şeyin üstünde durur; bildirim görünsün diye onun içine taşınır.
  const bildirimGeri = () => { if (bildirimKutu.parentNode !== document.body) document.body.append(bildirimKutu); };
  function bildir(metin, dugme, is) {
    const ust = [onay, haritaPencere, pencere].find(d => d.open);
    if (ust) ust.append(bildirimKutu); else bildirimGeri();
    clearTimeout(bildirimSayac);
    bildirimKutu.textContent = metin;
    if (dugme) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = dugme;
      b.onclick = () => { bildirimKutu.hidden = true; is(); };
      bildirimKutu.append(b);
    }
    bildirimKutu.hidden = false;
    bildirimSayac = setTimeout(() => { bildirimKutu.hidden = true; }, dugme ? 9000 : 4500);
  }

  const pencere = $('#pencere'), onay = $('#onay'), haritaPencere = $('#haritaPencere');
  function modalAc(d) {
    if (d.open) return;
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  function modalKapat(d) {
    if (!d.open) return;
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }
  function pencereAc(html) { bildirimGeri(); pencere.innerHTML = html; modalAc(pencere); pencere.scrollTop = 0; }
  function pencereKapat() { bildirimGeri(); modalKapat(pencere); pencere.innerHTML = ''; }
  pencere.addEventListener('cancel', e => { e.preventDefault(); pencereKapat(); });
  pencere.addEventListener('click', e => {
    if (e.target !== pencere) return;
    const r = pencere.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) pencereKapat();
  });

  function sor(s) {
    return new Promise(coz => {
      let bitti = false;
      onay.innerHTML = `<form novalidate class="pano">
        <h2>${esc(s.baslik)}</h2>
        ${s.metin ? `<p>${esc(s.metin)}</p>` : ''}
        <footer class="ikili">
          <button type="button" class="dugme cam" data-sonuc="vazgec">Vazgeç</button>
          <button type="submit" class="dugme ${s.tehlike ? 'dugme-tehlike' : 'dugme-ana'}">${esc(s.dugme || 'Tamam')}</button>
        </footer></form>`;
      const bitir = sonuc => {
        if (bitti) return;
        bitti = true;
        bildirimGeri();
        onay.onclick = onay.onclose = null;
        modalKapat(onay);
        onay.innerHTML = '';
        coz(sonuc);
      };
      $('form', onay).onsubmit = e => { e.preventDefault(); bitir('tamam'); };
      onay.onclick = e => { const b = e.target.closest('[data-sonuc]'); if (b) bitir(b.dataset.sonuc); };
      onay.onclose = () => bitir('vazgec');
      modalAc(onay);
    });
  }

  const pencereBas = ad => `<header class="pencere-bas"><h2>${ad}</h2>
    <button type="button" class="yuv" data-act="kapat" aria-label="Kapat">${ikon('kapat')}</button></header>`;

  /* ---------- Çizim ---------- */

  const govde = $('#govde'), rihtim = $('#rihtim');

  function pusulaSvg() {
    let cizikler = '';
    for (let a = 0; a < 360; a += 5) {
      if (a % 90 === 0) continue; // ana yönlerde harf durur
      const orta = a % 45 === 0, ara = a % 15 === 0;
      cizikler += `<line class="cizik${orta ? ' ana' : ''}" x1="150" y1="29" x2="150" y2="${orta ? 41 : ara ? 37 : 33}" transform="rotate(${a} 150 150)"/>`;
    }
    // Harfler: Kuzey, Doğu, Güney, Batı.
    return `<svg viewBox="0 0 300 300" role="img" aria-label="Yön göstergesi">
      <defs><linearGradient id="okRenk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#5fe6e6"/></linearGradient></defs>
      <g class="halka" id="halka">${cizikler}
        <text class="kuzey" x="150" y="36">K</text><text x="264" y="151">D</text><text x="150" y="266">G</text><text x="36" y="151">B</text>
      </g>
      <g class="ok" id="ok"><path class="huzme" d="M150 150 118 50A105 105 0 0 1 182 50z"/><path class="uc" d="M150 48c2 0 3.600 1 4.600 3l14 27c2 4-1.500 8-6 6.400L150 80l-12.600 4.400c-4.500 1.600-8-2.400-6-6.400l14-27c1-2 2.600-3 4.600-3z"/></g>
    </svg>`;
  }

  const otoGetirDugme = sinif => `<a class="dugme ${sinif}" href="${GETIR}" data-act="oto-getir">${ikon('simsek')}Otomatik kaydı getir</a>`;

  function bosCiz() {
    if (durum === 'araniyor') {
      const h = arama && arama.enIyi ? `Konum netleşiyor: yaklaşık ±${Math.round(arama.enIyi.dogruluk)} m` : 'Konum alınıyor';
      govde.innerHTML = `<div class="karsila"><div class="karsila-alt cam">
        <span class="donen" aria-hidden="true"></span>
        <h2>Park yeri kaydediliyor</h2><p id="aramaYazi" role="status">${esc(h)}</p>
        <div class="ikili">
          <button type="button" class="dugme cam" data-act="arama-iptal">Vazgeç</button>
          <button type="button" class="dugme cam" data-act="arama-yeter" id="yeterDugme"${arama && arama.enIyi ? '' : ' disabled'}>Bu yeterli</button>
        </div></div></div>`;
      return;
    }
    if (durum === 'bulunamadi') {
      const neden = aramaHata === 'izin'
        ? 'Konum izni verilmedi. İzni telefonun Ayarlar bölümünden açabilirsiniz.'
        : aramaHata === 'desteksiz' ? 'Bu tarayıcı konum bilgisini desteklemiyor.'
        : 'Kapalı otoparkta uydu sinyali ulaşmayabilir.';
      govde.innerHTML = `<div class="karsila"><div class="karsila-alt cam">
        <h2>Konum alınamadı</h2><p>${esc(neden)} Konumsuz kaydedip fotoğraf ve kat bilgisi ekleyebilirsiniz.</p>
        <button type="button" class="dugme dugme-ana" data-act="konumsuz">Konumsuz kaydet</button>
        <div class="ikili">
          <button type="button" class="dugme cam" data-act="arama-iptal">Vazgeç</button>
          ${aramaHata === 'desteksiz' ? '' : '<button type="button" class="dugme cam" data-act="kaydet">Yeniden dene</button>'}
        </div></div></div>`;
      return;
    }
    govde.innerHTML = `<div class="karsila"><div class="karsila-alt cam">
      <h2>Aracınız nerede?</h2>
      ${ayar.oto
        ? `<p>Araçtan indiğinizde kaydedilen yeri getirin ya da bulunduğunuz yeri şimdi kaydedin.</p>${otoGetirDugme('dugme-ana')}
           <button type="button" class="dugme cam" data-act="kaydet">${ikon('igne')}Şimdi kaydet</button>`
        : `<p>Park ettiğinizde kaydedin; dönüşte uygulama sizi aracınıza götürsün.</p>
           <button type="button" class="dugme dugme-ana" data-act="kaydet">${ikon('igne')}Park yerini kaydet</button>
           <button type="button" class="dugme cam" data-act="oto">${ikon('simsek')}Otomatik kaydı kur</button>`}
      </div></div>`;
  }

  function kayitliCiz() {
    const z = saatYaz(kayit.zaman);
    const yonBolumu = konumVar()
      ? `<section class="yon">
          <div class="kadran cam yok" id="pusula">${pusulaSvg()}
            <div class="kadran-ic"><p class="uzaklik" id="uzaklik">&nbsp;</p><p class="yon-yazi" id="yonYazi"></p><p class="yurume" id="yurume"></p></div>
          </div>
          <button type="button" class="hap cam" data-act="pusula" id="pusulaDugme" hidden>${ikon('pusula')}Pusulayı aç</button>
          <p class="kucuk" id="pusulaNot" hidden></p>
        </section>`
      : `<section class="kart cam konumsuz"><h2>Konum kaydedilmedi</h2><p>Aracın yanındaysanız ve gökyüzü açıksa konumu şimdi ekleyebilirsiniz.</p></section>`;

    govde.innerHTML = `<div class="park">
      ${yonBolumu}
      ${ayar.oto ? `<a class="hap cam" href="${GETIR}" data-act="oto-getir">${ikon('simsek')}Daha yeni otomatik kaydı getir</a>` : ''}
      <dl class="bilgi kart cam">
        <div><dt>${esc(kayit.zamanBelirsiz ? 'Park saati' : z.gun)}</dt><dd>${kayit.zamanBelirsiz ? '—' : esc(z.saat)}</dd></div>
        <div><dt>Geçen süre</dt><dd id="gecen">${kayit.zamanBelirsiz ? '—' : esc(gecenYaz(Date.now() - kayit.zaman))}</dd></div>
        <div><dt>Hassasiyet</dt><dd>${konumVar() && kayit.dogruluk ? '±' + Math.max(1, Math.round(kayit.dogruluk)) + ' m' : '—'}</dd></div>
      </dl>
      ${konumVar() ? (ayar.harita
        ? `<section class="harita-kart kart cam"><div class="harita" id="harita"></div>
            <button type="button" class="harita-ort" data-act="harita-buyut" aria-label="Haritayı büyüt"><span class="hap">${ikon('buyut')}Büyüt</span></button></section>`
        : `<button type="button" class="satir kart cam" data-act="harita-ac">${ikon('harita')}<span><b>Haritayı göster</b><small>Görüntüler OpenStreetMap'ten indirilir; bakılan bölge bu hizmete iletilir.</small></span></button>`) : ''}
      <section id="foto"></section>
      <label class="alan kart cam">${ikon('not')}<span class="gizli">Not</span>
        <input type="text" id="not" maxlength="200" autocomplete="off" placeholder="Not: kat, sıra, blok" value="${esc(kayit.not || '')}">
      </label>
      ${konumVar() ? `<button type="button" class="satir kart cam" data-act="paylas">${ikon('paylas')}<span><b>Konumu paylaş</b></span></button>` : ''}
    </div>`;
    fotoCiz();
    yonCiz();
    haritaKur();
    $('#not').addEventListener('input', e => {
      kayit.not = e.target.value;
      clearTimeout(notSayac);
      notSayac = setTimeout(() => { if (kayit) kayitYaz().catch(() => bildir('Not saklanamadı.')); }, 500);
    });
  }

  function fotoCiz() {
    const kutu = $('#foto');
    if (!kutu || !kayit) return;
    if (fotoUrl) { URL.revokeObjectURL(fotoUrl); fotoUrl = ''; }
    if (kayit.foto) {
      fotoUrl = URL.createObjectURL(new Blob([kayit.foto], { type: kayit.fotoTur || 'image/jpeg' }));
      kutu.innerHTML = `<button type="button" class="foto-resim kart cam" data-act="foto-ac" aria-label="Fotoğrafı büyüt"><img src="${fotoUrl}" alt="Park yerinin fotoğrafı"></button>`;
    } else {
      kutu.innerHTML = `<button type="button" class="satir kart cam" data-act="foto-cek">${ikon('kamera')}<span><b>Fotoğraf ekle</b><small>Kat ya da sütun numarasını çekin</small></span></button>`;
    }
  }

  // Kısa yoldan dönsün diye açı, önceki açıya en yakın eşdeğerine taşınır (350° -> 10° geçişinde geri sarmaz).
  const yakinAci = (hedef, onceki) => onceki + ((((hedef - onceki) % 360) + 540) % 360 - 180);

  function yonCiz() {
    const kutu = $('#pusula');
    if (!kutu || !konumVar()) return;
    const u = $('#uzaklik'), y = $('#yonYazi'), w = $('#yurume'), pd = $('#pusulaDugme'), pn = $('#pusulaNot');
    const bas = pusula === null ? 0 : pusula;
    halkaAci = yakinAci(-bas, halkaAci);
    $('#halka').style.transform = `rotate(${halkaAci.toFixed(1)}deg)`;
    const yazdir = (sinif, uz, yo, yu) => { kutu.className = 'kadran cam ' + sinif; u.textContent = uz; y.textContent = yo; w.textContent = yu || ''; };
    pd.hidden = pn.hidden = true;

    if (!simdi) {
      if (konumIzniYok) yazdir('yok yazili', 'Konum izni yok', 'Yol tarifi yine de çalışır.');
      else yazdir('yok yazili', 'Konumunuz alınıyor', 'Birkaç saniye sürebilir.');
      return;
    }
    const m = uzaklikHesapla(simdi, kayit);
    if (m <= Math.max(12, Math.min(40, simdi.dogruluk || 0))) {
      yazdir('yakin yazili', 'Aracın yanındasınız', `Kayıtlı nokta yaklaşık ${Math.max(1, Math.round(m))} m ötede`);
      return;
    }
    const yon = yonHesapla(simdi, kayit);
    okAci = yakinAci(yon - bas, okAci);
    $('#ok').style.transform = `rotate(${okAci.toFixed(1)}deg)`;
    yazdir('', uzaklikYaz(m), yonAdi(yon) + ' yönünde', yurumeYaz(m));
    // Pusula düğmesi: yön algılayıcısı olan cihazlarda, pusula açılana kadar görünür.
    pd.hidden = pusula !== null || !window.DeviceOrientationEvent || !('ontouchstart' in window);
    pn.hidden = false;
    pn.textContent = pusula === null ? 'Pusula kapalı: göstergenin üstü kuzeydir.' : 'Ok aracınızı gösterir. Telefonu yere paralel tutun.';
  }

  function ciz() {
    haritaBirak();
    const k = durum === 'kayitli' && !!kayit;
    document.documentElement.dataset.durum = k ? 'kayitli' : 'bos';
    rihtim.hidden = !k;
    if (k) {
      rihtim.innerHTML = (konumVar()
        ? `<a class="dugme dugme-ana" id="tarif" href="${esc(haritaBaglantisi(true))}" target="_blank" rel="noopener">${ikon('yol')}Yol tarifi</a>`
        : `<button type="button" class="dugme dugme-ana" data-act="konum-ekle">${ikon('igne')}Konumu ekle</button>`)
        + `<button type="button" class="dugme cam" data-act="aldim">${ikon('tamam')}Aracı aldım</button>`;
      kayitliCiz();
    } else {
      if (fotoUrl) { URL.revokeObjectURL(fotoUrl); fotoUrl = ''; }
      bosCiz();
    }
  }

  /* ---------- Harita (Leaflet; görüntüler OpenStreetMap) ---------- */

  let leafletSozu = null, kucukHarita = null, buyukHarita = null; // { m, ben }

  function leafletYukle() {
    if (!leafletSozu) leafletSozu = new Promise((coz, red) => {
      const c = document.createElement('link');
      c.rel = 'stylesheet'; c.href = 'vendor/leaflet.css';
      const s = document.createElement('script');
      s.src = 'vendor/leaflet.js'; s.onload = coz; s.onerror = () => { leafletSozu = null; red(new Error('Harita yüklenemedi')); };
      document.head.append(c, s);
    });
    return leafletSozu;
  }
  function haritaYap(kutu, sabit) {
    const m = L.map(kutu, sabit
      ? { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false }
      : { zoomControl: false });
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, detectRetina: true, attribution: '© OpenStreetMap' }).addTo(m);
    const arac = L.marker([kayit.lat, kayit.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'arac-igne', html: '<b>P</b>', iconSize: [40, 50], iconAnchor: [20, 50] }) }).addTo(m);
    const h = { m, arac, ben: null };
    benCiz(h); sigdir(h);
    return h;
  }
  function benCiz(h) {
    if (!simdi) return;
    const k = [simdi.lat, simdi.lon];
    if (h.ben) h.ben.setLatLng(k);
    else h.ben = L.marker(k, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ben-nokta', iconSize: [20, 20] }) }).addTo(h.m);
  }
  function sigdir(h) {
    const arac = [kayit.lat, kayit.lon];
    if (simdi && uzaklikHesapla(simdi, kayit) > 25) h.m.fitBounds([arac, [simdi.lat, simdi.lon]], { paddingTopLeft: [40, 70], paddingBottomRight: [40, 40], maxZoom: 18, animate: false });
    else h.m.setView(arac, 18, { animate: false });
  }
  function haritaKur() {
    if (!$('#harita')) return;
    leafletYukle().then(() => {
      const kutu = $('#harita');
      if (kutu && !kucukHarita && konumVar()) kucukHarita = haritaYap(kutu, true);
    }).catch(() => bildir('Harita yüklenemedi.'));
  }
  function haritaBirak() { if (kucukHarita) { kucukHarita.m.remove(); kucukHarita = null; } }
  function haritaGuncelle() {
    if (kucukHarita) { benCiz(kucukHarita); sigdir(kucukHarita); }
    if (buyukHarita) benCiz(buyukHarita);
  }
  function haritaBuyut() {
    leafletYukle().then(() => {
      if (!konumVar() || buyukHarita) return;
      haritaPencere.innerHTML = `<div class="harita" id="haritaBuyuk"></div><div class="orta-igne" aria-hidden="true"><b>P</b></div>
        <div class="harita-ust"><button type="button" class="yuv cam koyu" data-act="harita-sigdir" aria-label="İkisini de göster">${ikon('sigdir')}</button>
          <button type="button" class="yuv cam koyu" data-act="harita-kapat" aria-label="Kapat">${ikon('kapat')}</button></div>
        <div class="harita-alt">
          <button type="button" class="dugme cam koyu yalniz-bak" data-act="duzelt">${ikon('igne')}Yeri düzelt</button>
          <p class="cam koyu yalniz-duzelt">Haritayı kaydırıp iğneyi aracın yerine getirin.</p>
          <div class="ikili yalniz-duzelt"><button type="button" class="dugme cam koyu" data-act="duzelt-iptal">Vazgeç</button>
          <button type="button" class="dugme dugme-ana" data-act="duzelt-tamam">Buraya taşı</button></div>
        </div>`;
      haritaPencere.classList.remove('duzelt');
      modalAc(haritaPencere);
      buyukHarita = haritaYap($('#haritaBuyuk'), false);
    }).catch(() => bildir('Harita yüklenemedi.'));
  }
  function haritaKapat() {
    bildirimGeri();
    if (buyukHarita) { buyukHarita.m.remove(); buyukHarita = null; }
    modalKapat(haritaPencere);
    haritaPencere.innerHTML = '';
  }
  haritaPencere.addEventListener('cancel', e => { e.preventDefault(); haritaKapat(); });
  function duzeltKipi(acik) {
    haritaPencere.classList.toggle('duzelt', acik);
    if (acik) buyukHarita.m.setView([kayit.lat, kayit.lon], Math.max(18, buyukHarita.m.getZoom()), { animate: false });
  }
  async function duzeltTamam() {
    const c = buyukHarita.m.getCenter().wrap();
    kayit.lat = c.lat; kayit.lon = c.lng; kayit.dogruluk = null;
    haritaKapat();
    try { await kayitYaz(); bildir('Park yeri düzeltildi.'); } catch (e) { bildir('Düzeltme saklanamadı.'); }
    ciz();
  }

  /* ---------- Konum alma ---------- */

  function aramaTemizle() {
    if (!arama) return;
    try { navigator.geolocation.clearWatch(arama.izle); } catch (e) { /* zaten durmuş */ }
    clearInterval(arama.sayac);
    arama = null;
  }

  // ekle: var olan kayda konum eklenir; yoksa yeni kayıt açılır.
  function aramaBaslat(ekle) {
    if (arama) return;
    if (!navigator.geolocation) {
      if (ekle) { bildir('Bu tarayıcı konum bilgisini desteklemiyor.'); return; }
      aramaHata = 'desteksiz'; durum = 'bulunamadi'; ciz();
      return;
    }
    arama = { izle: 0, sayac: 0, basla: Date.now(), enIyi: null, ekle: !!ekle };
    aramaHata = '';
    if (!ekle) { durum = 'araniyor'; ciz(); } else bildir('Konum alınıyor.');

    arama.izle = navigator.geolocation.watchPosition(p => {
      if (!arama) return;
      const k = { lat: p.coords.latitude, lon: p.coords.longitude, dogruluk: p.coords.accuracy || 0 };
      if (!arama.enIyi || k.dogruluk <= arama.enIyi.dogruluk) arama.enIyi = k;
      if (arama.enIyi.dogruluk <= YETERLI_HASSASIYET) { aramaBitir(); return; }
      const yazi = $('#aramaYazi'), yeter = $('#yeterDugme');
      if (yazi) yazi.textContent = `Konum netleşiyor: yaklaşık ±${Math.round(arama.enIyi.dogruluk)} m`;
      if (yeter) yeter.disabled = false;
    }, e => {
      if (!arama) return;
      // İzin reddi kesindir; öteki hatalarda süre dolana kadar beklenir.
      if (e && e.code === 1) aramaBasarisiz('izin');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: VAZGECME_SURESI });

    arama.sayac = setInterval(() => {
      if (!arama) return;
      const gecen = Date.now() - arama.basla;
      if (arama.enIyi && gecen >= EN_UZUN_BEKLEME) aramaBitir();
      else if (!arama.enIyi && gecen >= VAZGECME_SURESI) aramaBasarisiz('bulunamadi');
    }, 400);
  }

  function aramaBasarisiz(neden) {
    const ekle = arama && arama.ekle;
    aramaTemizle();
    if (neden === 'izin') konumIzniYok = true;
    if (ekle) {
      bildir(neden === 'izin' ? 'Konum izni verilmedi.' : 'Konum alınamadı.');
      return;
    }
    aramaHata = neden;
    durum = 'bulunamadi';
    ciz();
  }

  const yeniKayit = ek => Object.assign({ lat: null, lon: null, dogruluk: null, zaman: Date.now(), not: '', foto: null, fotoTur: '' }, ek);

  async function aramaBitir() {
    if (!arama || !arama.enIyi) return;
    const k = arama.enIyi, ekle = arama.ekle;
    aramaTemizle();
    simdi = { lat: k.lat, lon: k.lon, dogruluk: k.dogruluk };
    konumIzniYok = false;
    if (ekle) {
      if (!kayit) return;
      Object.assign(kayit, k);
      try { await kayitYaz(); bildir('Konum eklendi.'); } catch (e) { bildir('Konum saklanamadı.'); }
      ciz(); izlemeBaslat();
      return;
    }
    await kaydet(yeniKayit(k), 'Park yeri kaydedildi.');
  }

  // Yeni kayıt açar; varsa eskisi geçmişe geçer.
  async function kaydet(yeni, mesaj) {
    clearTimeout(notSayac);
    const g = (kayit ? [kayit] : []).concat(gecmis).slice(0, GECMIS_SINIRI);
    try {
      await hepsiniYaz(yeni, g);
    } catch (e) {
      bildir('Kayıt saklanamadı.');
      durum = kayit ? 'kayitli' : 'bos'; ciz();
      return;
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    kayit = yeni; gecmis = g; durum = 'kayitli';
    ciz();
    window.scrollTo(0, 0);
    izlemeDurdur(); izlemeBaslat();
    bildir(mesaj);
  }

  async function aldim() {
    if (!kayit) return;
    clearTimeout(notSayac);
    aramaTemizle();
    const g = [kayit].concat(gecmis).slice(0, GECMIS_SINIRI);
    try { await hepsiniYaz(null, g); } catch (e) { bildir('Kayıt kapatılamadı.'); return; }
    izlemeDurdur();
    gecmis = g; kayit = null; durum = 'bos';
    ciz();
    window.scrollTo(0, 0);
    bildir('Kayıt geçmişe alındı.', 'Geri al', () => geriYukle(0));
  }

  /* ---------- Geçmiş ---------- */

  async function geriYukle(i) {
    const k = gecmis[i];
    if (!k) return;
    aramaTemizle();
    const g = (kayit ? [kayit] : []).concat(gecmis.filter(x => x !== k));
    try { await hepsiniYaz(k, g); } catch (e) { bildir('Kayıt açılamadı.'); return; }
    gecmis = g; kayit = k; durum = 'kayitli';
    pencereKapat(); ciz(); window.scrollTo(0, 0);
    izlemeDurdur(); izlemeBaslat();
  }
  function gecmisAc() {
    pencereAc(`<div class="pano">${pencereBas('Geçmiş')}
      ${gecmis.length ? `<ul class="liste">${gecmis.map((k, i) => {
        const z = saatYaz(k.zaman);
        const alt = [k.not, k.lat === null ? 'Konumsuz' : '', k.oto ? 'Otomatik kayıt' : '', k.foto ? 'Fotoğraflı' : ''].filter(Boolean).join(' · ');
        return `<li><button type="button" class="satir" data-act="geri-yukle" data-i="${i}">${ikon('igne')}<span><b>${k.zamanBelirsiz ? 'Saati bilinmiyor' : esc(z.gun + ' ' + z.saat)}</b><small>${esc(alt || 'Göstermek için dokunun')}</small></span></button>
          <button type="button" class="yuv" data-act="gecmis-sil" data-i="${i}" aria-label="Bu kaydı sil">${ikon('cop')}</button></li>`;
      }).join('')}</ul>` : '<p>Aldığınız araçların park yerleri burada durur. En son 20 kayıt saklanır.</p>'}</div>`);
  }
  async function gecmisSil(i) {
    const k = gecmis[i];
    const c = await sor({ baslik: 'Kayıt silinsin mi?', metin: 'Bu park yeri geçmişten kalıcı olarak silinir.', dugme: 'Sil', tehlike: true });
    if (c !== 'tamam') return;
    const g = gecmis.filter(x => x !== k);
    try { await yaz('gecmis', g); } catch (e) { bildir('Kayıt silinemedi.'); return; }
    gecmis = g;
    gecmisAc();
  }

  /* ---------- Otomatik kayıt (Kestirmeler) ---------- */

  const AY3 = ['oca', 'şub', 'mar', 'nis', 'may', 'haz', 'tem', 'ağu', 'eyl', 'eki', 'kas', 'ara'];
  const AY3EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  // Kestirme tarihi telefonun biçimiyle yazar: "25 Ara 2026 14:30", "25.12.2026 14:30", "Dec 25, 2026 at 2:30 PM".
  function tarihCoz(s) {
    const ay = ad => { const k = ad.toLocaleLowerCase('tr').slice(0, 3); const i = AY3.indexOf(k); return i >= 0 ? i : AY3EN.indexOf(ad.toLowerCase().slice(0, 3)); };
    let e, y, a, g;
    if ((e = /(\d{4})-(\d{2})-(\d{2})/.exec(s))) { y = +e[1]; a = e[2] - 1; g = +e[3]; }
    else if ((e = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(s))) { g = +e[1]; a = e[2] - 1; y = +e[3]; }
    else if ((e = /(\d{1,2})\s+(\p{L}{3,})\.?\s+(\d{4})/u.exec(s))) { g = +e[1]; a = ay(e[2]); y = +e[3]; }
    else if ((e = /(\p{L}{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/u.exec(s))) { a = ay(e[1]); g = +e[2]; y = +e[3]; }
    else return null;
    const t = /(ÖÖ|ÖS)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|ÖÖ|ÖS)?/i.exec(s.slice(e.index + e[0].length));
    if (!t || a < 0 || a > 11) return null;
    let sa = +t[2];
    const dilim = t[1] || t[4];
    if (dilim) sa = sa % 12 + (/PM|ÖS/i.test(dilim) ? 12 : 0);
    const d = new Date(y, a, g, sa, +t[3]).getTime();
    return isNaN(d) || d > Date.now() + 5 * 60000 ? null : d;
  }
  // "enlem;boylam;tarih"; Türkçe biçimde ondalık ayracı virgüldür.
  function otoCoz(metin) {
    const e = /(-?\d{1,2}[.,]\d+)\s*[;,\s]\s*(-?\d{1,3}[.,]\d+)([\s\S]*)/.exec(String(metin || ''));
    if (!e) return null;
    const lat = parseFloat(e[1].replace(',', '.')), lon = parseFloat(e[2].replace(',', '.'));
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return null;
    return { lat, lon, zaman: tarihCoz(e[3]) };
  }

  function yapistirAc() {
    pencereAc(`<div class="pano">${pencereBas('Otomatik kaydı getir')}
      <ol class="adim"><li>Kestirmeler açılıp kaydı kopyalar.</li><li>Sol üstteki geri bağlantısıyla ya da ekranın altını kaydırarak buraya dönün.</li><li>Aşağıdaki düğmeye, ardından çıkan <b>Yapıştır</b> yazısına dokunun.</li></ol>
      <button type="button" class="dugme dugme-ana" data-act="yapistir">${ikon('yapistir')}Kaydı yapıştır</button>
      <label class="alan elle"><span class="gizli">Kaydı elle yapıştırın</span><input type="text" id="elle" autocomplete="off" placeholder="ya da buraya basılı tutup yapıştırın"></label>
      <button type="button" class="metin-dugme" data-act="oto-kur">Kestirme bulunamadıysa kurulum adımları</button></div>`);
    $('#elle').addEventListener('input', e => { if (otoCoz(e.target.value)) otoAl(e.target.value); });
  }
  async function yapistir() {
    let metin = '';
    try { metin = await navigator.clipboard.readText(); }
    catch (e) { bildir('Pano okunamadı. Kaydı alttaki kutuya yapıştırın.'); return; }
    otoAl(metin);
  }
  async function otoAl(metin) {
    const o = otoCoz(metin);
    if (!o) { bildir('Panoda park kaydı yok. "Park Getir" kestirmesini yeniden çalıştırın.'); return; }
    const ayni = k => k.oto && k.lat === o.lat && k.lon === o.lon && (o.zaman === null || k.zaman === o.zaman);
    if (kayit && ayni(kayit)) { pencereKapat(); bildir('En son otomatik kayıt zaten ekranda.'); return; }
    let uyari = '';
    if (gecmis.some(ayni)) uyari = 'Bu otomatik kayıt daha önce getirilmiş ve kapatılmış. Araçtan son inişinizde yeni kayıt yapılmamış olabilir.';
    else if (kayit && o.zaman !== null && o.zaman < kayit.zaman) uyari = 'Otomatik kayıt, ekrandaki park yerinden daha eski.';
    if (uyari && await sor({ baslik: 'Yine de açılsın mı?', metin: uyari, dugme: 'Aç' }) !== 'tamam') return;
    pencereKapat();
    if (!ayar.oto) { ayar.oto = true; yaz('ayar', ayar).catch(() => {}); }
    await kaydet(yeniKayit({ lat: o.lat, lon: o.lon, zaman: o.zaman === null ? Date.now() : o.zaman, zamanBelirsiz: o.zaman === null, oto: true }),
      o.zaman === null ? 'Kayıt alındı, saati okunamadı.' : 'Otomatik kayıt alındı.');
  }

  function otoAc() {
    pencereAc(`<div class="pano">${pencereBas('Otomatik kayıt')}
      <p>iPhone, web uygulamalarının arka planda konum almasına izin vermez. Bu işi telefondaki <b>Kestirmeler</b> uygulaması yapar: araç bağlantısı kesildiği anda konumu kaydeder, siz de buradan getirirsiniz. Bir kez kurulur.</p>
      <h3>1. Otomasyon</h3>
      <ol class="adim">
        <li>Kestirmeler'de <b>Otomasyon</b> sekmesini açın, <b>+</b> simgesine dokunun.</li>
        <li><b>CarPlay</b> seçin, yalnız <b>Bağlantı Kesildiğinde</b> işaretli olsun. CarPlay yoksa <b>Bluetooth</b> ile aracınızı seçin.</li>
        <li><b>Hemen Çalıştır</b> seçin. iOS 27'de çalıştırmadan önce onay istemeyi kapatın, kilitliyken çalışmaya izin verin.</li>
        <li>Yeni boş otomasyona sırayla üç eylem ekleyin:
          <ul><li><b>Geçerli Konumu Al</b></li>
          <li><b>Metin</b>: içine <code>Enlem;Boylam;Tarih</code> düzeninde üç değişken koyun. İlk ikisi için <b>Geçerli Konum</b> değişkenini ekleyip üstüne dokunun, birinde <b>Enlem</b>, ötekinde <b>Boylam</b> seçin. Üçüncüsü <b>Geçerli Tarih</b>. Aralarına noktalı virgül yazın.</li>
          <li><b>Dosyayı Kaydet</b>: nereye kaydedileceğini sormayı kapatın, dosya yoluna <code>park-yeri.txt</code> yazın, varsa <b>üzerine yaz</b> seçeneğini açın.</li></ul></li>
      </ol>
      <h3>2. Getirme kestirmesi</h3>
      <ol class="adim">
        <li><b>Kestirmeler</b> sekmesinde <b>+</b> ile yeni kestirme açın, adını tam olarak <code>Park Getir</code> yazın. <button type="button" class="metin-dugme" data-act="ad-kopyala">Adı kopyala</button></li>
        <li>Sırayla ekleyin: <b>klasörden dosya alma</b> eylemi (Shortcuts klasörü, yol <code>park-yeri.txt</code>), içine o dosyayı koyduğunuz <b>Metin</b>, sonra <b>Panoya Kopyala</b>.</li>
      </ol>
      <h3>3. Deneme</h3>
      <p>Otomasyonu bir kez elle çalıştırıp konum ve dosya izinlerine <b>Her Zaman İzin Ver</b> deyin. Sonra aşağıdaki düğmeyle kaydı getirin.</p>
      <p class="kucuk">Eylem adları iOS sürümüne göre biraz değişebilir.</p>
      ${otoGetirDugme('dugme-ana')}
      ${ayar.oto ? '<button type="button" class="metin-dugme" data-act="oto-kapat">Bu özelliği kullanmıyorum, düğmeleri gizle</button>' : ''}
      <h3>Yedek olarak: Apple Haritalar</h3>
      <p>Haritalar da araç bağlantısı kesilince park yerini kendiliğinden işaretler. Ayarlar'da Haritalar bölümündeki park edilen konumu gösterme seçeneğini açık tutun.</p></div>`);
  }

  /* ---------- Dönüşte canlı uzaklık ve yön ---------- */

  function izlemeBaslat() {
    if (izleyici !== null || !navigator.geolocation || !konumVar() || document.hidden) return;
    izleyici = navigator.geolocation.watchPosition(p => {
      simdi = { lat: p.coords.latitude, lon: p.coords.longitude, dogruluk: p.coords.accuracy || 0 };
      konumIzniYok = false;
      yonCiz();
      haritaGuncelle();
    }, e => {
      if (e && e.code === 1) { konumIzniYok = true; yonCiz(); }
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  function izlemeDurdur() {
    if (izleyici === null) return;
    try { navigator.geolocation.clearWatch(izleyici); } catch (e) { /* zaten durmuş */ }
    izleyici = null;
  }

  function yonOlayi(e) {
    let b = null;
    if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) b = e.webkitCompassHeading; // iPhone
    else if (e.absolute === true && typeof e.alpha === 'number') b = 360 - e.alpha;
    if (b === null) return;
    const ekranAci = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
    pusula = (b + ekranAci + 360) % 360;
    // Algılayıcı saniyede onlarca kez bildirir; ekran her karede en çok bir kez çizilir.
    if (!kareBekliyor) { kareBekliyor = true; requestAnimationFrame(() => { kareBekliyor = false; yonCiz(); }); }
  }
  function pusulaDinle() {
    if (pusulaDinleniyor) return;
    pusulaDinleniyor = true;
    window.addEventListener('deviceorientationabsolute', yonOlayi, true);
    window.addEventListener('deviceorientation', yonOlayi, true);
  }
  // iPhone pusula için her açılışta bir dokunuşla izin ister.
  async function pusulaAc() {
    const D = window.DeviceOrientationEvent;
    if (!D) return;
    if (typeof D.requestPermission === 'function') {
      let sonuc = '';
      try { sonuc = await D.requestPermission(); } catch (e) { /* aşağıda bildirilir */ }
      if (sonuc !== 'granted') { bildir('Pusula izni verilmedi.'); return; }
    }
    pusulaDinle();
    setTimeout(() => { if (pusula === null) bildir('Bu cihazda pusula bilgisi alınamadı.'); }, 2500);
  }

  /* ---------- Fotoğraf ---------- */

  const fotoSec = $('#fotoSec');

  function resimYukle(url) {
    return new Promise((coz, red) => {
      const r = new Image();
      r.onload = () => coz(r);
      r.onerror = () => red(new Error('Resim okunamadı'));
      r.src = url;
    });
  }
  // Fotoğraf en çok 1600 piksele küçültülür; depoda az yer tutar.
  async function fotoKucult(dosya) {
    const url = URL.createObjectURL(dosya);
    try {
      const r = await resimYukle(url);
      const oran = Math.min(1, 1600 / Math.max(r.naturalWidth, r.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(r.naturalWidth * oran));
      c.height = Math.max(1, Math.round(r.naturalHeight * oran));
      c.getContext('2d').drawImage(r, 0, 0, c.width, c.height);
      const blob = await new Promise(coz => c.toBlob(coz, 'image/jpeg', 0.82));
      if (!blob) throw new Error('Resim dönüştürülemedi');
      return await blob.arrayBuffer();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  fotoSec.addEventListener('change', async () => {
    const dosya = fotoSec.files && fotoSec.files[0];
    fotoSec.value = '';
    if (!dosya || !kayit) return;
    const hedef = kayit;
    try {
      const veri = await fotoKucult(dosya);
      if (kayit !== hedef) return; // bu arada kayıt değişmiş
      kayit.foto = veri;
      kayit.fotoTur = 'image/jpeg';
      await kayitYaz();
    } catch (e) {
      bildir('Fotoğraf eklenemedi.');
      return;
    }
    if (pencere.open) pencereKapat();
    ciz();
  });

  function fotoAc() {
    if (!kayit || !kayit.foto || !fotoUrl) return;
    pencereAc(`<div class="pano">${pencereBas('Fotoğraf')}
      <img class="buyuk-foto" src="${fotoUrl}" alt="Park yerinin fotoğrafı">
      <div class="ikili"><button type="button" class="dugme dugme-tehlike" data-act="foto-sil">Sil</button>
        <button type="button" class="dugme cam" data-act="foto-cek">${ikon('kamera')}Yeniden çek</button></div></div>`);
  }

  /* ---------- Öteki işlemler ---------- */

  async function paylas() {
    if (!konumVar()) return;
    const url = haritaBaglantisi(false);
    const metin = 'Aracın park yeri' + (kayit.not ? ' (' + kayit.not + ')' : '');
    if (navigator.share) {
      try { await navigator.share({ title: 'Park yeri', text: metin, url }); } catch (e) { /* kullanıcı vazgeçti */ }
      return;
    }
    try { await navigator.clipboard.writeText(metin + ': ' + url); bildir('Konum bağlantısı kopyalandı.'); }
    catch (e) { bildir('Bağlantı kopyalanamadı.'); }
  }

  function bilgiAc() {
    const ayakta = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    pencereAc(`<div class="pano">${pencereBas('Park Yeri')}
      <p>Dönerken uygulamayı açın: büyük ok aracın yönünü, ortadaki sayı uzaklığı gösterir. <b>Yol tarifi</b> Haritalar'da yürüme tarifini açar.</p>
      <p>Kapalı otoparkta konum birkaç on metre kayabilir. Kat ve sıra bilgisini nota yazın ya da fotoğraf ekleyin. Kayan konumu büyük haritadaki <b>Yeri düzelt</b> ile düzeltebilirsiniz.</p>
      <p>Kayıtlar yalnızca bu cihazda durur. Konum yol tarifi aldığınızda ya da paylaştığınızda cihazdan çıkar. Harita açıksa bakılan bölge OpenStreetMap'e iletilir. Uygulama ana ekrandan kaldırılırsa kayıtlar silinir.</p>
      ${ayakta ? '' : '<p>Ana ekrana eklemek için Safari\'de Paylaş düğmesine, ardından "Ana Ekrana Ekle" seçeneğine dokunun.</p>'}
      ${ayar.harita ? '<button type="button" class="dugme cam" data-act="harita-gizle">Haritayı kapat</button>' : ''}
      <p class="kucuk">Sürüm ${SURUM}</p></div>`);
  }
  async function ayarYaz(ek) {
    Object.assign(ayar, ek);
    ciz();
    try { await yaz('ayar', ayar); } catch (e) { bildir('Seçim saklanamadı.'); }
  }

  /* ---------- Olaylar ---------- */

  const EYLEM = {
    'kaydet': () => aramaBaslat(false),
    'arama-iptal': () => { aramaTemizle(); durum = 'bos'; ciz(); },
    'arama-yeter': aramaBitir,
    'konumsuz': () => { aramaTemizle(); return kaydet(yeniKayit(), 'Kaydedildi. Fotoğraf ya da not ekleyin.'); },
    'konum-ekle': () => aramaBaslat(true),
    'pusula': pusulaAc,
    'paylas': paylas,
    'aldim': aldim,
    'bilgi': bilgiAc,
    'gecmis': gecmisAc,
    'geri-yukle': b => geriYukle(+b.dataset.i),
    'gecmis-sil': b => gecmisSil(+b.dataset.i),
    'oto': otoAc,
    'oto-kur': otoAc,
    'oto-getir': yapistirAc, // bağlantı aynı dokunuşta Kestirmeler'i de açar
    'oto-kapat': () => { pencereKapat(); return ayarYaz({ oto: false }); },
    'ad-kopyala': () => navigator.clipboard.writeText('Park Getir').then(() => bildir('Ad kopyalandı.')).catch(() => bildir('Kopyalanamadı.')),
    'yapistir': yapistir,
    'harita-ac': () => ayarYaz({ harita: true }),
    'harita-gizle': () => { pencereKapat(); return ayarYaz({ harita: false }); },
    'harita-buyut': haritaBuyut,
    'harita-kapat': haritaKapat,
    'harita-sigdir': () => sigdir(buyukHarita),
    'duzelt': () => duzeltKipi(true),
    'duzelt-iptal': () => duzeltKipi(false),
    'duzelt-tamam': duzeltTamam,
    'kapat': pencereKapat,
    'foto-cek': () => fotoSec.click(),
    'foto-ac': fotoAc,
    'foto-sil': async () => {
      const c = await sor({ baslik: 'Fotoğraf silinsin mi?', dugme: 'Sil', tehlike: true });
      if (c !== 'tamam' || !kayit) return;
      kayit.foto = null;
      kayit.fotoTur = '';
      try { await kayitYaz(); } catch (h) { bildir('Fotoğraf silinemedi.'); return; }
      pencereKapat();
      fotoCiz();
    },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b && EYLEM[b.dataset.act]) EYLEM[b.dataset.act](b);
  });

  function gecenGuncelle() {
    const g = $('#gecen');
    if (g && kayit && !kayit.zamanBelirsiz && !document.hidden) g.textContent = gecenYaz(Date.now() - kayit.zaman);
  }
  // Ekran kapalıyken konum izlenmez; pil harcanmasın.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      izlemeDurdur();
      if (kayit && durum === 'kayitli') { clearTimeout(notSayac); kayitYaz().catch(() => {}); }
    } else if (durum === 'kayitli') { izlemeBaslat(); gecenGuncelle(); }
  });
  setInterval(gecenGuncelle, 20000);

  /* ---------- Başlangıç ---------- */

  const hataCiz = (b, m) => { govde.innerHTML = `<div class="karsila"><div class="karsila-alt cam"><h2>${b}</h2><p>${m}</p></div></div>`; };

  async function basla() {
    if (!window.indexedDB) { hataCiz('Depo kullanılamıyor', 'Tarayıcı bu sayfaya kayıt saklama izni vermiyor. Gizli sekmede açtıysanız normal sekmede deneyin.'); return; }
    try {
      db = await dbAc();
      kayit = (await oku('simdi')) || null;
      gecmis = (await oku('gecmis')) || [];
      ayar = Object.assign(ayar, await oku('ayar'));
    } catch (e) {
      hataCiz('Kayıt açılamadı', 'Tarayıcının deposuna ulaşılamadı. Uygulamayı kapatıp yeniden açın.');
      return;
    }
    durum = kayit ? 'kayitli' : 'bos';
    ciz();
    if (kayit) izlemeBaslat();
    // İzin sorusu gerektirmeyen cihazlarda pusula kendiliğinden dinlenir.
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission !== 'function') pusulaDinle();
  }

  basla();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
