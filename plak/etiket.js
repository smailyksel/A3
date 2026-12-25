/* Şarkı adını, sanatçıyı ve kapak resmini dosyanın içindeki etiketten okur (MP3, M4A, FLAC).
   Etiket yoksa dosya adından çıkarır: "Sanatçı - Şarkı.mp3". */
'use strict';

function etiketOku(tampon, dosyaAdi) {
  const b = new Uint8Array(tampon), v = new DataView(tampon);
  const harf = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  const utf8 = (i, n) => new TextDecoder().decode(b.subarray(i, i + n));
  const temiz = s => s.split('\0')[0].trim();
  const son = {};

  function id3() {
    const surum = b[3], yedi = i => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
    const bit = Math.min(10 + yedi(6), b.length), eski = surum === 2;
    let i = 10;
    if (b[5] & 64 && !eski) i += surum === 4 ? yedi(10) : v.getUint32(10) + 4;
    while (i + 10 < bit && b[i]) {
      const kod = harf(i, eski ? 3 : 4);
      const boy = eski ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5] : surum === 4 ? yedi(i + 4) : v.getUint32(i + 4);
      const bas = i + (eski ? 6 : 10);
      if (boy < 1 || bas + boy > bit) break;
      const alan = { TIT2: 'ad', TT2: 'ad', TPE1: 'kim', TP1: 'kim' }[kod];
      if (alan) {
        const p = b.subarray(bas + 1, bas + boy), tur = b[bas];
        // Türkçe dosyalarda "Latin-1" denen metin çoğunlukla windows-1254'tür.
        const c = tur === 1 ? (p[0] === 0xfe ? 'utf-16be' : 'utf-16le') : ['windows-1254', '', 'utf-16be', 'utf-8'][tur];
        if (c) son[alan] = temiz(new TextDecoder(c).decode(p));
      }
      if ((kod === 'APIC' || kod === 'PIC') && !son.kapak) {
        // kodlama, tür metni, resim cinsi, açıklama, resim: başlangıç imzadan bulunur
        son.kapak = resim(bas, bas + boy);
      }
      i = bas + boy;
    }
  }

  function resim(i, bit) {
    for (let k = i, sinir = Math.min(bit - 4, i + 600); k < sinir; k++) {
      if ((b[k] === 0xff && b[k + 1] === 0xd8 && b[k + 2] === 0xff) || (b[k] === 0x89 && b[k + 1] === 0x50 && b[k + 2] === 0x4e)) return b.slice(k, bit);
    }
    return undefined;
  }

  function mp4(i, bit) {
    while (i + 8 <= bit) {
      let boy = v.getUint32(i), bas = i + 8;
      const tur = harf(i + 4, 4);
      if (boy === 1 && i + 16 <= bit) { boy = Number(v.getBigUint64(i + 8)); bas = i + 16; }
      if (boy === 0) boy = bit - i;
      if (boy < 8 || i + boy > bit) return;
      if (['moov', 'udta', 'ilst'].includes(tur)) mp4(bas, i + boy);
      else if (tur === 'meta') mp4(harf(bas + 4, 4) === 'hdlr' ? bas : bas + 4, i + boy);
      else if ((tur === '\u00a9nam' || tur === '\u00a9ART') && boy > 24) son[tur === '\u00a9nam' ? 'ad' : 'kim'] = temiz(utf8(bas + 16, boy - 24));
      else if (tur === 'covr' && boy > 24) son.kapak = resim(bas + 16, i + boy);
      i += boy;
    }
  }

  function flac() {
    for (let i = 4, bitti = false; !bitti && i + 4 < b.length;) {
      const boy = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
      bitti = !!(b[i] & 128);
      if ((b[i] & 127) === 4) {
        let j = i + 8 + v.getUint32(i + 4, true);
        const adet = v.getUint32(j, true);
        j += 4;
        for (let k = 0; k < adet; k++) {
          const n = v.getUint32(j, true), s = utf8(j + 4, n), e = s.indexOf('=');
          const alan = { TITLE: 'ad', ARTIST: 'kim' }[s.slice(0, e).toUpperCase()];
          if (alan && !son[alan]) son[alan] = s.slice(e + 1).trim();
          j += 4 + n;
        }
      }
      if ((b[i] & 127) === 6 && !son.kapak) son.kapak = resim(i + 4, i + 4 + boy);
      i += 4 + boy;
    }
  }

  try {
    if (harf(0, 3) === 'ID3') id3();
    else if (harf(4, 4) === 'ftyp') mp4(0, b.length);
    else if (harf(0, 4) === 'fLaC') flac();
  } catch { /* bozuk etiket: dosya adı kullanılır */ }

  const yalin = dosyaAdi.normalize('NFC').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const p = yalin.match(/^(.+?)\s+[-–]\s+(.+)$/);
  const sira = p && /^\d+$/.test(p[1]);
  return { ad: son.ad || (p ? p[2] : yalin) || 'Adsız şarkı', kim: son.kim || (!son.ad && p && !sira ? p[1] : ''), kapak: son.kapak };
}
