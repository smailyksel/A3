/* Sihirli Takvim: Türkçe söz çözümleyici.
   "23 Kasım saat 10:00'da bana çiçek almam gerektiğini hatırlat" gibi bir cümleden
   tarihi, saati, yinelemeyi ve hatırlatma metnini çıkarır. Dışarıya hiçbir şey göndermez.

   cozumle(metin, simdi) -> { metin, tarih: Date|null, tekrar: ''|'gun'|'haftaici'|'hafta'|'ay'|'yil',
                              saatVar, gecmis }
   tarih null ise cümlede ne tarih ne saat bulunmuştur. */
(function (kok) {
  'use strict';

  const BIRLER = { bir: 1, iki: 2, 'üç': 3, 'dört': 4, 'dörd': 4, 'beş': 5, 'altı': 6, yedi: 7, sekiz: 8, dokuz: 9 };
  const ONLAR = { on: 10, yirmi: 20, otuz: 30, 'kırk': 40, elli: 50 };
  const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
  const GUNLER = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];

  const B = Object.keys(BIRLER).join('|');
  const SAYI = `(?:\\d{1,2}|(?:${Object.keys(ONLAR).join('|')})(?: ?(?:${B}))?|${B})`;
  const IKIHANE = `(?:\\d{2}|(?:${Object.keys(ONLAR).join('|')})(?: (?:${B}))?)`;
  const BAS = '(?<![\\p{L}\\d])', SON = '(?![\\p{L}\\d])';
  const DE = "(?:[' ]?[dt][ea])";                                   // 10'da, 10 da, dokuzda
  const EK = "(?:'?(?:[dt][ea]n?|y?[eaıiuü]|s?[ıiuü](?:n[ea]|nd[ea])?|n[ıiuü]))?"; // 5'i, 5'inde, 10'a
  const AY = `(${AYLAR.join('|')})`;
  const GUN = '(pazartesi|cumartesi|pazar|salı|çarşamba|perşembe|cuma)';
  const DILIM = "(gece yarısı(?:nda)?|öğleden sonra|öğleyin|öğlen|öğle|sabahleyin|sabaha|sabah|ikindi|akşamleyin|akşamüstü|akşama|akşam|geceleyin|gece)(?! (?:yeme[kğ]|namaz|ezan))";

  const re = k => new RegExp(BAS + k + SON, 'u');

  function sayi(s) {
    if (/^\d+$/.test(s)) return +s;
    let t = 0, k = s;
    for (const o in ONLAR) if (k.startsWith(o)) { t = ONLAR[o]; k = k.slice(o.length).trim(); break; }
    return t + (BIRLER[k] || 0);
  }
  const gunEkle = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  function ayEkle(d, n) {
    const son = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), son));
  }

  // Hatırlatılan işi, ekranda kullanıcıya seslenecek biçime çevirir.
  function seslen(m) {
    return m
      .replace(/([\p{L}]+m)([ae])m (?:gerektiğini|lazım olduğunu|gerekiyor|gerek|lazım)$/u, '$1$2n gerekiyor')
      .replace(/([\p{L}]{2,}m)[ae]m[ıi]$/u, (t, k) => k + (/[aıou][^aeıioöuü]*$/.test(k) ? 'a' : 'e') + 'n gerekiyor')
      .replace(/([\p{L}]+)([ae])c[ae]ğ[ıi]m[ıi]$/u, (t, k, u) => k + u + (u === 'a' ? 'caksın' : 'ceksin'))
      .replace(/([\p{L}]+[aeıiuü])m olduğunu$/u, '$1n var')
      .replace(/ olduğunu$/u, ' var')
      .replace(/([\p{L}]{2,}m[ae]y[ıi])$/u, '$1 unutma');
  }

  function cozumle(giris, simdi) {
    simdi = simdi || new Date();
    const bugun = gunEkle(simdi, 0);
    let ham = String(giris).normalize('NFC').replace(/[’‘´`]/g, "'").replace(/\s+/g, ' ').trim();
    let k = ham.toLocaleLowerCase('tr-TR');
    if (k.length !== ham.length) ham = k; // konumlar kaymasın

    // Kalıbı bulur, cümleden çıkarır, eşleşmeyi döndürür.
    const al = kalip => {
      const m = re(kalip).exec(k);
      if (!m) return null;
      const bos = ' | ';
      k = k.slice(0, m.index) + bos + k.slice(m.index + m[0].length);
      ham = ham.slice(0, m.index) + bos + ham.slice(m.index + m[0].length);
      return m;
    };

    let m, gun = null, saat = null, dk = 0, kesin = false, an = null, tekrar = '', haftaGunu = null, gecmis = false, yilVar = false, bugunDendi = false, gecersiz = false;

    /* ----- Süre: "10 dakika sonra", "bir buçuk saat sonra" ----- */
    if ((m = al(`(?:(${SAYI}) saat )?(${SAYI}) (?:dakika|dk) sonra(?:ya|sına|sında)?`)))
      an = new Date(simdi.getTime() + ((m[1] ? sayi(m[1]) * 60 : 0) + sayi(m[2])) * 60000);
    else if ((m = al(`(yarım|çeyrek|${SAYI})( buçuk)? saat sonra(?:ya|sına|sında)?`)))
      an = new Date(simdi.getTime() + (m[1] === 'yarım' ? 30 : m[1] === 'çeyrek' ? 15 : sayi(m[1]) * 60 + (m[2] ? 30 : 0)) * 60000);

    /* ----- Yineleme ----- */
    if ((m = al('(?:hafta ?içi her gün|her hafta ?içi|hafta ?içleri)'))) tekrar = 'haftaici';
    else if ((m = al(`her ayın (${SAYI})${EK}`))) { tekrar = 'ay'; gun = ayGunu(sayi(m[1])); }
    else if ((m = al(`her (?:hafta )?${GUN}(?: günü)?`))) { tekrar = 'hafta'; haftaGunu = GUNLER.indexOf(m[1]); }
    else if ((m = al(`her (?:yıl|sene)`))) tekrar = 'yil';
    else if ((m = al('her ay'))) tekrar = 'ay';
    else if ((m = al('her hafta'))) tekrar = 'hafta';
    else if ((m = al('her gün'))) tekrar = 'gun';
    else if ((m = al('her(?= (?:sabah|akşam|gece|öğle))'))) tekrar = 'gun';

    function ayGunu(n, kayma) {
      if (n < 1 || n > 31) return null;
      for (let i = kayma || 0; i < 14; i++) {
        const d = new Date(simdi.getFullYear(), simdi.getMonth() + i, n);
        if (d.getDate() === n && d >= bugun) return d;
      }
      return null;
    }
    function tarihKur(g, a, y) {
      const yil = y || simdi.getFullYear();
      let d = new Date(yil, a, g);
      if (d.getMonth() !== a || d.getDate() !== g) {
        if (!y && a === 1 && g === 29) { let z = yil; while (new Date(z, 1, 29).getMonth() !== 1) z++; return new Date(z, 1, 29); }
        gecersiz = true; // 31 Şubat gibi
        return null;
      }
      if (d < bugun) { if (y) gecmis = true; else d = new Date(yil + 1, a, g); }
      yilVar = !!y;
      return d;
    }

    /* ----- Tarih ----- */
    const TK = '(?: (?:tarihinde|tarihi|günü))?';
    if (!gun && haftaGunu === null) {
      if ((m = al(`(\\d{1,2})[./-](\\d{1,2})[./-](20\\d{2})${EK}${TK}`))) gun = tarihKur(+m[1], m[2] - 1, +m[3]);
      else if ((m = al(`(\\d{1,2})/(\\d{1,2})${EK}${TK}`))) gun = tarihKur(+m[1], m[2] - 1);
      else if ((m = al(`(${SAYI}) ${AY}(?: (20\\d{2}))?${EK}${TK}`))) gun = tarihKur(sayi(m[1]), AYLAR.indexOf(m[2]), m[3] && +m[3]);
      else if ((m = al(`${AY}'?[ıiuü]n (${SAYI})${EK}${TK}`))) gun = tarihKur(sayi(m[2]), AYLAR.indexOf(m[1]));
      else if ((m = al(`(gelecek |önümüzdeki |bu )?ayın (${SAYI})${EK}${TK}`))) gun = ayGunu(sayi(m[2]), /gel|önü/.test(m[1] || '') ? 1 : 0);
      else if ((m = al(`(${SAYI}) (gün|hafta|ay|yıl|sene) sonra(?:ya|sına|sında)?`))) {
        const n = sayi(m[1]);
        gun = m[2] === 'gün' ? gunEkle(bugun, n) : m[2] === 'hafta' ? gunEkle(bugun, 7 * n) : ayEkle(bugun, m[2] === 'ay' ? n : 12 * n);
      }
      else if ((m = al('(?:yarından sonra(?:ki gün)?|öbür ?gün|öbürsü gün)'))) gun = gunEkle(bugun, 2);
      else if ((m = al("yarın(?:'?a)?"))) gun = gunEkle(bugun, 1);
      else if ((m = al('haftaya bugün'))) gun = gunEkle(bugun, 7);
      else if ((m = al(`(?:haftaya|(?:gelecek|önümüzdeki) hafta) ${GUN}(?: günü)?`)))
        gun = gunEkle(bugun, 7 - (bugun.getDay() + 6) % 7 + (GUNLER.indexOf(m[1]) + 6) % 7);
      else if ((m = al('(?:haftaya|(?:gelecek|önümüzdeki) hafta)'))) gun = gunEkle(bugun, 7);
      else if ((m = al('(?:gelecek|önümüzdeki) ay'))) gun = ayEkle(bugun, 1);
      else if ((m = al('(?:bu )?ay sonu(?:nda)?'))) gun = new Date(bugun.getFullYear(), bugun.getMonth() + 1, 0);
      else if ((m = al('(?:bu )?hafta ?sonu(?:nda)?'))) haftaGunu = 6;
      else if ((m = al("bugün(?:'?e)?"))) { gun = bugun; bugunDendi = true; }
      else if ((m = al('bu(?= (?:sabah|akşam|gece|öğle|ikindi))'))) { gun = bugun; bugunDendi = true; }
      else if ((m = al(`(?:bu |önümüzdeki |gelecek )?${GUN}(?: günü(?:ne)?|'?y[ae])?(?! (?:alışveriş|yeri|çanta|araba))`))) haftaGunu = GUNLER.indexOf(m[1]);
    }

    /* ----- Saat ----- */
    let dilim = null;
    if (!an) {
      if ((m = al(`(?:saat )?([01]?\\d|2[0-4])[:.]([0-5]\\d)${EK}`))) { saat = +m[1]; dk = +m[2]; kesin = m[1][0] === '0' && m[1].length === 2; }
      else if ((m = al(`(?:saat )?(${SAYI})${EK} (çeyrek|${SAYI})(?: dakika)? geçe`))) { saat = sayi(m[1]); dk = m[2] === 'çeyrek' ? 15 : sayi(m[2]); }
      else if ((m = al(`(?:saat )?(${SAYI})${EK} (çeyrek|${SAYI})(?: dakika)? (?:kala|var)`))) { saat = sayi(m[1]) - 1 || 12; dk = 60 - (m[2] === 'çeyrek' ? 15 : sayi(m[2])); }
      else if ((m = al(`(?:saat )?(${SAYI}) buçuk${DE}?`))) { saat = sayi(m[1]); dk = 30; }
      else if ((m = al(`saat (${SAYI}) (${IKIHANE})${DE}?`))) { saat = sayi(m[1]); dk = sayi(m[2]); }
      else if ((m = al(`saat (${SAYI})${EK}(?: [dt][ea])?`))) saat = sayi(m[1]);
      else if ((m = al(`(?<=(?:sabah|akşam|gece|öğlen|öğle|sonra|ikindi) )(${SAYI})${DE}`))) saat = sayi(m[1]);
      else if ((m = al(`(\\d{1,2}|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on bir|on iki)'?[dt][ea]`))) saat = sayi(m[1]);
      if (saat !== null && (saat > 24 || dk > 59)) { saat = null; dk = 0; }
      if (saat === 24) { saat = 0; kesin = true; if (gun) gun = gunEkle(gun, 1); }
      if ((m = al(DILIM))) dilim = m[1];
    }

    let sonrakiGun = false;
    const d = dilim || '';
    if (saat === null && dilim) {
      kesin = true;
      if (d.startsWith('gece yarısı')) { saat = 0; sonrakiGun = true; }
      else saat = d.startsWith('sabah') ? 9 : d === 'öğleden sonra' ? 15 : d.startsWith('öğle') ? 12 : d === 'ikindi' ? 16 : d.startsWith('akşam') ? 19 : 22;
    } else if (saat !== null && dilim) {
      kesin = true;
      if (/^(akşam|ikindi|öğleden)/.test(d)) { if (saat < 12) saat += 12; }
      else if (d.startsWith('öğle')) { if (saat < 6) saat += 12; }
      else if (d.startsWith('gece')) { if (saat === 12) { saat = 0; sonrakiGun = true; } else if (saat >= 8 && saat < 12) saat += 12; else if (saat < 6 && bugunDendi) sonrakiGun = true; }
    } else if (saat !== null && !kesin && saat >= 1 && saat <= 6) saat += 12; // "saat 3'te" gündüzdür

    /* ----- Birleştirme ----- */
    const saatVar = saat !== null || !!an;
    let tarih = null;
    if (gecersiz) tarih = null;
    else if (an) { tarih = an; tarih.setSeconds(0, 0); if (tarih <= simdi) tarih = new Date(+tarih + 60000); }
    else if (gun || haftaGunu !== null || saat !== null || tekrar) {
      const s = saat === null ? 9 : saat;
      const kur = (g, h) => new Date(g.getFullYear(), g.getMonth(), g.getDate() + (sonrakiGun ? 1 : 0), h, dk);
      if (haftaGunu !== null) {
        const g = gunEkle(bugun, (haftaGunu - bugun.getDay() + 7) % 7);
        tarih = kur(g, s);
        if (tarih <= simdi) tarih = kur(gunEkle(g, 7), s);
      } else if (gun) {
        tarih = kur(gun, s);
        if (tarih <= simdi && !gecmis) {
          if (!kesin && saat !== null && saat < 12 && kur(gun, saat + 12) > simdi) tarih = kur(gun, saat + 12);
          else if (saat === null) tarih = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate(), simdi.getHours() + 1);
          else if (tekrar === 'ay') tarih = kur(ayEkle(gun, 1), s);
          else if (!bugunDendi && !yilVar) tarih = kur(ayEkle(gun, 12), s);
          else gecmis = true;
        }
      } else {
        tarih = kur(bugun, s);
        if (tarih <= simdi) tarih = !kesin && saat !== null && saat < 12 && kur(bugun, saat + 12) > simdi ? kur(bugun, saat + 12) : kur(gunEkle(bugun, 1), s);
      }
      if (tekrar === 'haftaici') while (tarih.getDay() % 6 === 0) tarih.setDate(tarih.getDate() + 1);
    }

    /* ----- Kalan metin ----- */
    const cikar = kalip => { while (al(kalip)); };
    cikar('(?:bir )?(?:hatırlatıcı|hatırlatma|alarm)(?:yı|ı)? (?:kurar mısın|kurun|kur|ekler misin|ekle|oluştur|koy|ayarla)');
    cikar('(?:hatırlat(?:ır mısın(?:ız)?|abilir misin|ıver|ın|sana|)|uyar(?:ır mısın|ın|sana|)|haber ver(?:ir misin|)|not (?:al|et)|unutturma)');
    cikar('(?:bana|beni|lütfen|tarihinde|saatinde|tarihi|saat|diye)');
    let metin = ham.replace(/\s*\|\s*/g, ' ').replace(/\s+([,.;:!?'])/g, '$1').replace(/\s+/g, ' ')
      .replace(/^[\s,.;:!?'"-]+|[\s,.;:!?'"-]+$/g, '').replace(/^(?:ve|için|de|da)\s+/iu, '').replace(/\s+(?:için|ve)$/iu, '').trim();
    metin = seslen(metin);
    if (metin) metin = metin[0].toLocaleUpperCase('tr-TR') + metin.slice(1);
    return { metin, tarih, tekrar, saatVar, gecmis };
  }

  kok.cozumle = cozumle;
  if (typeof module !== 'undefined') module.exports = cozumle;
})(typeof self !== 'undefined' ? self : globalThis);
