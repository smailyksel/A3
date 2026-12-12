/* Cebimde: cihazlar arası eşitleme (Supabase).
   Kayıtlar buluta gönderilmeden önce bu cihazda şifrelenir (AES-GCM, 256 bit).
   Şifreleme anahtarı kullanıcının parolasından türetilir ve sunucuya hiç gitmez;
   sunucuya giriş için de parolanın kendisi değil, ondan ayrıca türetilen bir değer
   gönderilir. Bu yüzden sunucuda yalnızca okunamayan veri, kaydın kimliği ve
   değişme zamanı durur. Parola unutulursa buluttaki kayıtlar açılamaz; cihazlardaki
   kayıtlar ise yerinde kalır.

   Kurulum: aşağıdaki iki değeri Supabase projesinin "Project Settings > API"
   sayfasından doldurun (Project URL ve anon/publishable key). Bu anahtar herkese
   açık olmak üzere tasarlanmıştır; verileri tablo kuralları (RLS) korur. */
(() => {
  'use strict';

  const ADRES = '';   // örnek: https://abcdefgh.supabase.co
  const ANAHTAR = ''; // anon (publishable) key

  const OTURUM_ANAHTAR = 'cebimde.bulut.v1';
  const KOVA = 'dosyalar';
  const TUR = 250000; // PBKDF2 tekrar sayısı
  const PARCA = 40;   // tek istekte alınan kayıt sayısı

  const ayarli = () => /^https:\/\/[\w.-]+$/.test(ADRES.replace(/\/$/, '')) && ANAHTAR.length > 20;
  const kok = () => ADRES.replace(/\/$/, '');

  /* ---------- Yardımcılar ---------- */

  const kodla = new TextEncoder(), coz = new TextDecoder();
  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64Oku(s) {
    const t = atob(s), u = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
    return u;
  }
  const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rastgele = n => crypto.getRandomValues(new Uint8Array(n));

  class BulutHatasi extends Error {
    constructor(metin, tur) { super(metin); this.tur = tur || 'genel'; }
  }

  /* ---------- Oturum bilgisi ---------- */

  function oturumOku() {
    try { return JSON.parse(localStorage.getItem(OTURUM_ANAHTAR) || 'null'); } catch (e) { return null; }
  }
  function oturumYaz(o) {
    try {
      if (o) localStorage.setItem(OTURUM_ANAHTAR, JSON.stringify(o)); else localStorage.removeItem(OTURUM_ANAHTAR);
    } catch (e) { /* depo yazılamıyorsa oturum bu açılışla sınırlı kalır */ }
  }

  /* ---------- Anahtar deposu ---------- */

  // Türetilen anahtar dışa aktarılamaz biçimde cihazın veritabanında tutulur;
  // böylece her açılışta parola sorulmaz.
  const anahtarDeposu = (() => {
    let acilis = null;
    const ac = () => acilis || (acilis = new Promise((coz_, red) => {
      const i = indexedDB.open('cebimde-bulut', 1);
      i.onupgradeneeded = () => { i.result.createObjectStore('anahtar'); };
      i.onsuccess = () => coz_(i.result);
      i.onerror = () => { acilis = null; red(i.error); };
    }));
    const islem = (mod, f) => ac().then(vt => new Promise((coz_, red) => {
      const t = vt.transaction('anahtar', mod);
      const istek = f(t.objectStore('anahtar'));
      t.oncomplete = () => coz_(istek.result);
      t.onerror = t.onabort = () => red(t.error);
    }));
    return {
      yaz: k => islem('readwrite', s => s.put(k, 'kasa')),
      oku: () => islem('readonly', s => s.get('kasa')),
      sil: () => islem('readwrite', s => s.delete('kasa')),
    };
  })();

  /* ---------- Şifreleme ---------- */

  async function turet(parola, tuz, kullanim) {
    const ham = await crypto.subtle.importKey('raw', kodla.encode(parola.normalize('NFC')), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const p = { name: 'PBKDF2', hash: 'SHA-256', salt: tuz, iterations: TUR };
    if (kullanim === 'giris') return new Uint8Array(await crypto.subtle.deriveBits(p, ham, 256));
    return crypto.subtle.deriveKey(p, ham, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // Sunucuya parola yerine bu değer gönderilir.
  async function girisDegeri(eposta, parola) {
    return 'c1.' + b64url(await turet(parola, kodla.encode('cebimde-giris|' + eposta), 'giris'));
  }

  async function sifrele(anahtar, veri, ek) {
    const iv = rastgele(12);
    const sifreli = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: kodla.encode(ek) }, anahtar, veri));
    const sonuc = new Uint8Array(12 + sifreli.length);
    sonuc.set(iv); sonuc.set(sifreli, 12);
    return sonuc;
  }
  async function ac(anahtar, paket, ek) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: paket.subarray(0, 12), additionalData: kodla.encode(ek) }, anahtar, paket.subarray(12)));
  }

  /* ---------- Sunucu istekleri ---------- */

  async function istek(yol, s) {
    s = s || {};
    const baslik = Object.assign({ apikey: ANAHTAR }, s.baslik || {});
    if (s.belirtec) baslik.Authorization = 'Bearer ' + s.belirtec;
    if (s.json !== undefined) baslik['Content-Type'] = 'application/json';
    let y;
    try {
      y = await fetch(kok() + yol, {
        method: s.yontem || 'GET',
        headers: baslik,
        body: s.json !== undefined ? JSON.stringify(s.json) : s.govde,
        cache: 'no-store',
      });
    } catch (e) {
      throw new BulutHatasi('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.', 'ag');
    }
    if (s.ham) return y;
    let govde = null;
    const metin = await y.text();
    try { govde = metin ? JSON.parse(metin) : null; } catch (e) { govde = metin; }
    if (!y.ok) {
      const ileti = govde && (govde.msg || govde.message || govde.error_description || govde.error) || '';
      const h = new BulutHatasi(String(ileti || ('Sunucu hatası: ' + y.status)), y.status === 401 ? 'yetki' : 'sunucu');
      h.durum = y.status; h.kod = govde && (govde.error_code || govde.code);
      throw h;
    }
    return govde;
  }

  function oturumKaydet(eposta, yanit, ek) {
    const o = Object.assign(oturumOku() || {}, ek || {}, {
      eposta,
      kullanici: yanit.user.id,
      erisim: yanit.access_token,
      yenileme: yanit.refresh_token,
      bitis: Date.now() + (Number(yanit.expires_in) || 3600) * 1000,
    });
    oturumYaz(o);
    return o;
  }

  // Erişim belirteci bitmek üzereyse yenilenir. Yenileme belirteci her kullanımda değişir.
  async function belirtec() {
    const o = oturumOku();
    if (!o || !o.yenileme) throw new BulutHatasi('Oturum açık değil.', 'oturum');
    if (o.erisim && o.bitis - Date.now() > 120000) return o;
    let y;
    try {
      y = await istek('/auth/v1/token?grant_type=refresh_token', { yontem: 'POST', json: { refresh_token: o.yenileme } });
    } catch (e) {
      if (e.tur === 'ag') throw e;
      oturumYaz(Object.assign(o, { erisim: '', yenileme: '', dustu: true }));
      throw new BulutHatasi('Oturumun süresi doldu. Eşitlemeye devam etmek için yeniden giriş yapın.', 'oturum');
    }
    return oturumKaydet(o.eposta, y);
  }

  /* ---------- Kasa: tuz ve parola sınaması ---------- */

  const SINAMA = 'cebimde-kasa-1';

  async function kasaHazirla(o, parola) {
    const satir = await istek('/rest/v1/kasalar?select=tuz,sinama', { belirtec: o.erisim });
    let anahtar;
    if (satir && satir[0]) {
      anahtar = await turet(parola, b64Oku(satir[0].tuz), 'sifre');
      try {
        const m = coz.decode(await ac(anahtar, b64Oku(satir[0].sinama), 'kasa'));
        if (m !== SINAMA) throw new Error();
      } catch (e) {
        throw new BulutHatasi('Parola buluttaki kayıtları açmadı.', 'parola');
      }
    } else {
      const tuz = rastgele(16);
      anahtar = await turet(parola, tuz, 'sifre');
      const sinama = await sifrele(anahtar, kodla.encode(SINAMA), 'kasa');
      await istek('/rest/v1/kasalar', { yontem: 'POST', belirtec: o.erisim, json: { tuz: b64(tuz), sinama: b64(sinama) }, baslik: { Prefer: 'return=minimal' } });
    }
    await anahtarDeposu.yaz(anahtar);
    return anahtar;
  }

  /* ---------- Giriş, hesap açma, çıkış ---------- */

  const epostaDuzelt = e => String(e || '').trim().toLowerCase();

  async function girisYap(eposta, parola) {
    eposta = epostaDuzelt(eposta);
    const deger = await girisDegeri(eposta, parola);
    let y;
    try {
      y = await istek('/auth/v1/token?grant_type=password', { yontem: 'POST', json: { email: eposta, password: deger } });
    } catch (e) {
      if (e.tur === 'ag') throw e;
      if (/confirm/i.test(e.message) || e.kod === 'email_not_confirmed') throw new BulutHatasi('E-posta adresi henüz doğrulanmadı. Gelen kutunuzdaki bağlantıya dokunun, sonra yeniden giriş yapın.', 'dogrulama');
      throw new BulutHatasi('E-posta ya da parola yanlış.', 'parola');
    }
    const o = oturumKaydet(eposta, y, { dustu: false, sonEsitleme: 0, yuklenen: [] });
    try {
      await kasaHazirla(o, parola);
    } catch (e) {
      oturumYaz(null);
      throw e;
    }
    return oturumOku();
  }

  async function hesapAc(eposta, parola) {
    eposta = epostaDuzelt(eposta);
    const deger = await girisDegeri(eposta, parola);
    let y;
    try {
      y = await istek('/auth/v1/signup', { yontem: 'POST', json: { email: eposta, password: deger } });
    } catch (e) {
      if (e.tur === 'ag') throw e;
      if (/already|registered|exists/i.test(e.message)) throw new BulutHatasi('Bu e-posta ile açılmış bir hesap var. Giriş yapın.', 'var');
      if (/signup.*disabled|not allowed/i.test(e.message)) throw new BulutHatasi('Yeni hesap açılması kapatılmış.', 'kapali');
      throw new BulutHatasi('Hesap açılamadı: ' + e.message, 'sunucu');
    }
    if (!y || !y.access_token) return { dogrulamaBekliyor: true };
    const o = oturumKaydet(eposta, y, { dustu: false, sonEsitleme: 0, yuklenen: [] });
    await kasaHazirla(o, parola);
    return oturumOku();
  }

  async function cikis() {
    const o = oturumOku();
    if (o && o.erisim) {
      try { await istek('/auth/v1/logout', { yontem: 'POST', belirtec: o.erisim }); } catch (e) { /* çevrimdışıysa yerelde kapatmak yeter */ }
    }
    oturumYaz(null);
    try { await anahtarDeposu.sil(); } catch (e) { /* zaten yok */ }
  }

  /* ---------- Eşitleme ---------- */

  const kilitli = f => (navigator.locks && navigator.locks.request ? navigator.locks.request('cebimde-esitleme', f) : f());

  async function hepsiniAl(o) {
    const satirlar = [];
    for (let bas = 0; ; bas += 1000) {
      const p = await istek(`/rest/v1/kayitlar?select=id,g,silindi&order=id&limit=1000&offset=${bas}`, { belirtec: o.erisim });
      satirlar.push(...p);
      if (p.length < 1000) return satirlar;
    }
  }

  /* d: {
       anlik(): { liste adı -> kayıtlar[], silinen: {id: zaman} }  (o anki yerel veri)
       uygula(gelen)                                               (buluttan gelenleri birleştirir)
       dosyalar(): [{ id, tip }]                                   (kayıtlarda adı geçen dosyalar)
       dosyaOku(id), dosyaYaz(id, kayit), dosyaVarMi(id) } */
  async function esitle(d) {
    if (!ayarli()) throw new BulutHatasi('Eşitleme ayarlanmadı.', 'ayar');
    return kilitli(async () => {
      let o = await belirtec();
      let anahtar = null;
      try { anahtar = await anahtarDeposu.oku(); } catch (e) { anahtar = null; }
      if (!anahtar) throw new BulutHatasi('Bu cihazda şifre anahtarı yok. Çıkış yapıp yeniden giriş yapın.', 'anahtar');

      const LISTELER = ['notlar', 'kartlar', 'tarihler', 'belgeler'];
      const uzak = new Map();
      for (const s of await hepsiniAl(o)) uzak.set(s.id, s);

      // Yerel kayıtların ve silme izlerinin değişme zamanı.
      const yerel = d.anlik();
      const yerelZaman = new Map();
      const yerelKayit = new Map();
      for (const l of LISTELER) for (const k of yerel[l]) { yerelZaman.set(k.id, k.g); yerelKayit.set(k.id, { l, k }); }
      for (const id of Object.keys(yerel.silinen)) yerelZaman.set(id, Math.max(yerelZaman.get(id) || 0, yerel.silinen[id]));

      // 1. Buluttaki yenileri al.
      const alinacak = [...uzak.values()].filter(s => s.g > (yerelZaman.get(s.id) || 0)).map(s => s.id);
      const gelen = { notlar: [], kartlar: [], tarihler: [], belgeler: [], silinen: {} };
      let bozuk = 0;
      for (let i = 0; i < alinacak.length; i += PARCA) {
        const liste = alinacak.slice(i, i + PARCA).map(x => '"' + x + '"').join(',');
        o = await belirtec();
        const satirlar = await istek(`/rest/v1/kayitlar?select=id,g,silindi,veri&id=in.(${encodeURIComponent(liste)})`, { belirtec: o.erisim });
        for (const s of satirlar) {
          if (s.silindi) { gelen.silinen[s.id] = s.g; continue; }
          try {
            const p = JSON.parse(coz.decode(await ac(anahtar, b64Oku(s.veri), 'kayit:' + s.id)));
            if (LISTELER.includes(p.l) && p.k && p.k.id === s.id) gelen[p.l].push(p.k); else bozuk++;
          } catch (e) { bozuk++; }
        }
      }
      if (alinacak.length) d.uygula(gelen);

      // 2. Bu cihazdaki yenileri gönder (birleştirmeden sonraki hâliyle).
      const son = d.anlik();
      const gonderilecek = [];
      for (const l of LISTELER) {
        for (const k of son[l]) {
          const s = uzak.get(k.id);
          if (s && s.g >= k.g) continue;
          const paket = await sifrele(anahtar, kodla.encode(JSON.stringify({ l, k })), 'kayit:' + k.id);
          gonderilecek.push({ id: k.id, g: k.g, silindi: false, veri: b64(paket) });
        }
      }
      for (const id of Object.keys(son.silinen)) {
        const z = son.silinen[id], s = uzak.get(id);
        if (s && s.g >= z) continue;
        if (son.notlar.concat(son.kartlar, son.tarihler, son.belgeler).some(k => k.id === id && k.g > z)) continue;
        gonderilecek.push({ id, g: z, silindi: true, veri: '' });
      }
      for (let i = 0; i < gonderilecek.length; i += 200) {
        o = await belirtec();
        await istek('/rest/v1/kayitlar?on_conflict=kullanici,id', {
          yontem: 'POST', belirtec: o.erisim, json: gonderilecek.slice(i, i + 200),
          baslik: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        });
      }

      // 3. Dosyalar: bu cihazda olup bulutta olmayanlar gönderilir, eksikler indirilir.
      const yuklenen = new Set((oturumOku() || {}).yuklenen || []);
      let eksikDosya = 0;
      for (const f of d.dosyalar()) {
        const yol = `${KOVA}/${o.kullanici}/${encodeURIComponent(f.id)}`;
        const varMi = await d.dosyaVarMi(f.id);
        if (varMi && !yuklenen.has(f.id)) {
          const k = await d.dosyaOku(f.id);
          if (!k || !k.veri) continue;
          const paket = await sifrele(anahtar, new Uint8Array(k.veri), 'dosya:' + f.id);
          o = await belirtec();
          await istek('/storage/v1/object/' + yol, { yontem: 'POST', belirtec: o.erisim, govde: new Blob([paket]), baslik: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' } });
          yuklenen.add(f.id);
        } else if (!varMi) {
          o = await belirtec();
          const y = await istek('/storage/v1/object/authenticated/' + yol, { belirtec: o.erisim, ham: true });
          if (!y.ok) { eksikDosya++; continue; }
          try {
            const icerik = await ac(anahtar, new Uint8Array(await y.arrayBuffer()), 'dosya:' + f.id);
            await d.dosyaYaz(f.id, { tip: f.tip, veri: icerik.buffer });
            yuklenen.add(f.id);
          } catch (e) { eksikDosya++; }
        }
      }

      // 4. Hiçbir kayda bağlı olmayan eski dosyalar buluttan silinir. Yeni yüklenenlere
      //    bir gün dokunulmaz; kaydı henüz diğer cihazdan gelmemiş olabilir.
      const bagli = new Set(d.dosyalar().map(f => f.id));
      try {
        const liste = await istek(`/storage/v1/object/list/${KOVA}`, { yontem: 'POST', belirtec: o.erisim, json: { prefix: o.kullanici, limit: 1000, offset: 0 } });
        const sil = (liste || []).filter(x => x && x.name && !bagli.has(x.name) && Date.parse(x.created_at || 0) < Date.now() - 864e5).map(x => o.kullanici + '/' + x.name);
        if (sil.length) await istek(`/storage/v1/object/${KOVA}`, { yontem: 'DELETE', belirtec: o.erisim, json: { prefixes: sil } });
        for (const id of [...yuklenen]) if (!bagli.has(id)) yuklenen.delete(id);
      } catch (e) { /* temizlik bir dahaki eşitlemeye kalır */ }

      const sonuc = { alinan: alinacak.length, gonderilen: gonderilecek.length, bozuk, eksikDosya, zaman: Date.now() };
      oturumYaz(Object.assign(oturumOku() || {}, { yuklenen: [...yuklenen], sonEsitleme: sonuc.zaman }));
      return sonuc;
    });
  }

  window.cebimdeBulut = {
    ayarli,
    oturum: () => { const o = oturumOku(); return o && o.kullanici ? o : null; },
    girisYap, hesapAc, cikis, esitle, BulutHatasi,
  };
})();
