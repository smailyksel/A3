/* Sihirli Takvim: takvim, sesle ekleme ve çalan hatırlatma.
   Kayıtlar yalnızca bu cihazda (localStorage) durur.

   Kayıt: { id, metin, an, tekrar, sonraki, ertele, bitti }
     an       ilk zamanı (ms)        sonraki  sıradaki çalma zamanı (ms)
     ertele   ertelendiyse o zaman   bitti    tek seferlik kayıt görüldüyse true */
'use strict';
{
const $ = id => document.getElementById(id);
const DEPO = 'sihirli-takvim', DK = 60000;
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const TEKRAR = { '': 'Bir kez', gun: 'Her gün', haftaici: 'Hafta içi her gün', hafta: 'Her hafta', ay: 'Her ay', yil: 'Her yıl' };
// Her ayın göğü: ana ışık, ikinci ışık, parıltı
const GOK = ['#2a7fd0 #3fb9e6 #e2f4ff', '#c23f6e #f08a7c #ffe1dc', '#1f9a86 #7ccf8a #eaffd9', '#d0568c #ffa9b8 #fff0f3',
  '#1f9d5c #a4d65a #f6ffd0', '#0f94b8 #45dcc4 #fff2b8', '#0a7fd0 #18d0d8 #fff0a8', '#d9702a #ffb648 #fff3c9',
  '#b5552d #e8a13d #ffeac2', '#b8402a #f07a35 #ffdca8', '#8f3340 #d9723f #ffd9b8', '#1f78c8 #18bfc9 #dcf5ff'];

const iki = n => String(n).padStart(2, '0');
const gunNo = d => d.getFullYear() + '-' + iki(d.getMonth() + 1) + '-' + iki(d.getDate());
const gunden = s => { const [y, a, g] = s.split('-').map(Number); return new Date(y, a - 1, g); };
const saatYaz = d => iki(d.getHours()) + ':' + iki(d.getMinutes());
const gunBas = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const tarihYaz = (d, ek) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', ...ek });
function yakinYaz(d) {
  const f = Math.round((gunBas(d) - gunBas(new Date())) / 864e5);
  return f === 0 ? 'Bugün' : f === 1 ? 'Yarın' : tarihYaz(d, d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {});
}
function el(ad, ozellik, ...cocuk) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(ozellik || {})) k === 'tikla' ? e.addEventListener('click', v) : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...cocuk.filter(c => c != null));
  return e;
}

/* ---------- Kayıtlar ---------- */
let kayitlar = [];
const oku = () => { try { const v = JSON.parse(localStorage.getItem(DEPO)); kayitlar = Array.isArray(v) ? v : []; } catch (e) { kayitlar = []; } };
function yaz() {
  try { localStorage.setItem(DEPO, JSON.stringify(kayitlar)); return true; } catch (e) { return false; }
}
oku();

// Yinelenen kaydın o güne düşüp düşmediği
function duser(k, gun) {
  const b = new Date(k.an), ilk = gunBas(b);
  if (!k.tekrar) return +gun === +ilk;
  if (gun < ilk) return false;
  const son = new Date(gun.getFullYear(), gun.getMonth() + 1, 0).getDate();
  const ayGunu = gun.getDate() === Math.min(b.getDate(), son);
  switch (k.tekrar) {
    case 'gun': return true;
    case 'haftaici': return gun.getDay() % 6 !== 0;
    case 'hafta': return gun.getDay() === b.getDay();
    case 'ay': return ayGunu;
    default: return ayGunu && gun.getMonth() === b.getMonth();
  }
}
function sonrakiAn(k, sonra) {
  const b = new Date(k.an), g = gunBas(new Date(Math.max(sonra, k.an)));
  for (let i = 0; i < 800; i++) {
    const d = new Date(g.getFullYear(), g.getMonth(), g.getDate() + i);
    const an = new Date(d.getFullYear(), d.getMonth(), d.getDate(), b.getHours(), b.getMinutes()).getTime();
    if (an > sonra && duser(k, d)) return an;
  }
  return null;
}
const calmaAni = k => k.bitti ? Infinity : k.ertele || k.sonraki;
const gunKayit = gun => kayitlar.filter(k => duser(k, gun)).sort((a, b) => saatYaz(new Date(a.an)).localeCompare(saatYaz(new Date(b.an))));
const gorulduMu = (k, gun) => k.tekrar ? new Date(k.sonraki) > new Date(+gun + 864e5 - 1) && gun <= new Date() : k.bitti;

function kaydet(k) {
  k.bitti = false; k.ertele = null;
  k.sonraki = k.tekrar ? sonrakiAn({ ...k }, Date.now() - 1) : k.an;
  const i = kayitlar.findIndex(x => x.id === k.id);
  if (i < 0) kayitlar.push(k); else kayitlar[i] = k;
  const tamam = yaz();
  cizKayit();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return tamam;
}
function sil(id) { kayitlar = kayitlar.filter(k => k.id !== id); yaz(); cizKayit(); }
const yeniNo = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- Takvim ---------- */
let bugun = gunBas(new Date()), yeniId = null, gorunen = '';
function ayCiz(yil, ay) {
  const ilk = new Date(yil, ay, 1), bos = (ilk.getDay() + 6) % 7, son = new Date(yil, ay + 1, 0).getDate();
  const izgara = el('div', { className: 'izgara' });
  for (let i = 0; i < bos; i++) izgara.append(el('i'));
  for (let g = 1; g <= son; g++) {
    const d = new Date(yil, ay, g), b = el('button', { className: 'gun' + (d.getDay() % 6 ? '' : ' sonu') + (g + bos <= 7 ? ' ilk' : ''), type: 'button' }, el('span', {}, String(g)));
    b.dataset.g = gunNo(d);
    izgara.append(b);
  }
  const ad = el('span', {}, AYLAR[ay]);
  ad.style.gridColumn = Math.min(bos, 4) + 1 + ' / -1';
  const s = el('section', { className: 'ay' }, el('h2', {}, ad), el('div', { className: 'ay-cam' }, izgara));
  s.dataset.ay = yil + '-' + ay;
  return s;
}
function ayEkle(n) {
  const s = $('aylar').lastElementChild.dataset.ay.split('-').map(Number);
  for (let i = 1; i <= n; i++) { const d = new Date(s[0], s[1] + i, 1); $('aylar').append(ayCiz(d.getFullYear(), d.getMonth())); }
  cizKayit();
}
function cizKayit() {
  for (const b of document.querySelectorAll('.gun')) {
    const d = gunden(b.dataset.g), l = kayitlar.length ? gunKayit(d) : [];
    while (b.childNodes.length > 1) b.lastChild.remove();
    b.classList.toggle('bugun', +d === +bugun);
    const cok = l.length > 3 ? 2 : 3;
    for (const k of l.slice(0, cok)) b.append(el('em', { className: (gorulduMu(k, d) ? 'bitti' : '') + (k.id === yeniId && gunNo(new Date(k.an)) === b.dataset.g ? ' yeni' : '') }, k.metin));
    if (l.length > cok) b.append(el('small', {}, '+' + (l.length - cok)));
    b.setAttribute('aria-label', tarihYaz(d) + (l.length ? ', ' + l.length + ' hatırlatma' : ''));
  }
  yeniId = null;
}
const aySec = d => document.querySelector(`[data-ay="${d.getFullYear()}-${d.getMonth()}"]`);
function git(d, yumusak) {
  const s0 = $('aylar').lastElementChild.dataset.ay.split('-').map(Number);
  const eksik = (d.getFullYear() - s0[0]) * 12 + d.getMonth() - s0[1];
  if (eksik > 0 && eksik < 600) ayEkle(eksik + 2);
  const s = aySec(d);
  if (s) s.scrollIntoView({ behavior: yumusak && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant', block: 'start' });
}
const kureler = [];
function gokyuzu(ay) {
  const r = GOK[ay].split(' ');
  'abc'.split('').forEach((h, i) => document.documentElement.style.setProperty('--' + h, r[i]));
  const sayi = r.map(x => [1, 3, 5].map(i => Math.pow(parseInt(x.slice(i, i + 2), 16) / 255, 1.15)));
  for (const k of kureler) k.renkler = sayi;
}
function kaydirildi() {
  const cizgi = innerHeight * .42;
  let s = null;
  for (const a of document.querySelectorAll('.ay')) { if (a.getBoundingClientRect().top > cizgi) break; s = a; }
  if (s && s.dataset.ay !== gorunen) {
    gorunen = s.dataset.ay;
    const [y, a] = gorunen.split('-').map(Number);
    $('ayAd').textContent = AYLAR[a]; $('yilAd').textContent = y;
    gokyuzu(a);
  }
  if (document.documentElement.scrollHeight - scrollY - innerHeight < 1500) ayEkle(6);
}
function bugunYaz() {
  $('bugunAd').textContent = bugun.toLocaleDateString('tr-TR', { weekday: 'short' }).toLocaleUpperCase('tr-TR');
  $('bugunSayi').textContent = bugun.getDate();
}

/* ---------- Gün ve düzenleme sayfaları ---------- */
function gunAc(d) {
  onayKapat();
  const s = $('gunSayfa'), l = gunKayit(d);
  const ic = el('div', { className: 'sayfa-ic' }, el('h2', { id: 'gunBaslik' }, tarihYaz(d, { weekday: undefined }), el('small', {}, d.toLocaleDateString('tr-TR', { weekday: 'long' }) + (l.length ? '' : ', hatırlatma yok'))));
  if (l.length) ic.append(el('ul', { className: 'liste' }, ...l.map(k => el('li', {}, el('button', { type: 'button', className: gorulduMu(k, d) ? 'bitti' : '', tikla: () => { s.close(); duzenAc(k); } },
    el('time', {}, saatYaz(new Date(k.an))), el('span', {}, k.metin, k.tekrar ? el('small', {}, TEKRAR[k.tekrar]) : k.ertele ? el('small', {}, saatYaz(new Date(k.ertele)) + ' için ertelendi') : null))))));
  const yarim = new Date(Date.now() + 60 * DK);
  ic.append(el('div', { className: 'sira' },
    el('button', { type: 'button', className: 'dugme ana', tikla: () => { s.close(); duzenAc({ metin: '', an: +new Date(d.getFullYear(), d.getMonth(), d.getDate(), +d === +bugun && yarim.getDate() === d.getDate() ? yarim.getHours() : 9), tekrar: '' }); } }, 'Bu güne ekle'),
    el('button', { type: 'button', className: 'dugme', tikla: () => s.close() }, 'Kapat')));
  s.replaceChildren(ic); s.showModal();
}

function duzenAc(k, not) {
  onayKapat();
  const s = $('duzenSayfa'), d = k.an ? new Date(k.an) : null;
  const metin = el('input', { id: 'fMetin', type: 'text', value: k.metin, autocomplete: 'off', placeholder: 'Çiçek al', maxLength: 300 });
  const gun = el('input', { id: 'fGun', type: 'date', value: d ? gunNo(d) : '', required: true });
  const saat = el('input', { id: 'fSaat', type: 'time', value: d ? saatYaz(d) : '', required: true });
  const tekrar = el('select', { id: 'fTekrar' }, ...Object.entries(TEKRAR).map(([v, t]) => el('option', { value: v }, t)));
  tekrar.value = k.tekrar || '';
  const uyari = el('p', { className: 'uyari', role: 'alert' }, not || '');
  const kaydetDugme = () => {
    if (!metin.value.trim()) { uyari.textContent = 'Neyi hatırlatayım? Birkaç kelime yazın.'; metin.focus(); return; }
    if (!gun.value || !saat.value) { uyari.textContent = 'Tarih ve saat seçin.'; return; }
    const g = gunden(gun.value), [h, m] = saat.value.split(':').map(Number);
    const an = +new Date(g.getFullYear(), g.getMonth(), g.getDate(), h, m);
    if (!tekrar.value && an <= Date.now()) { uyari.textContent = 'Bu zaman geçti. İleri bir tarih ya da saat seçin.'; return; }
    s.close();
    ekle({ id: k.id || yeniNo(), metin: metin.value.trim(), an, tekrar: tekrar.value });
  };
  const form = el('form', { className: 'sayfa-ic', noValidate: true, onsubmit: e => { e.preventDefault(); kaydetDugme(); } },
    el('h2', { id: 'duzenBaslik' }, k.id ? 'Hatırlatmayı düzenle' : 'Yeni hatırlatma'), uyari,
    el('label', { className: 'alan' }, 'Ne hatırlatayım?', metin),
    el('div', { className: 'iki' }, el('label', { className: 'alan' }, 'Gün', gun), el('label', { className: 'alan' }, 'Saat', saat)),
    el('label', { className: 'alan' }, 'Yineleme', tekrar),
    el('div', { className: 'sira' }, el('button', { type: 'submit', className: 'dugme ana' }, 'Kaydet'),
      k.id ? el('button', { type: 'button', className: 'dugme sil', tikla: () => { s.close(); sil(k.id); bilgi('Silindi', k.metin, [['Geri al', () => ekle(k)]]); } }, 'Sil') : null,
      el('button', { type: 'button', className: 'dugme', tikla: () => s.close() }, 'Vazgeç'),
      k.id ? aktarDugme(k) : null));
  s.replaceChildren(form); s.showModal();
}
for (const s of [$('gunSayfa'), $('duzenSayfa')]) s.addEventListener('click', e => { if (e.target === s) s.close(); });

/* ---------- Telefonun takvimine aktarma ----------
   Web uygulaması kapalıyken çalamaz; aktarılan kayıt için uyarıyı telefonun takvimi verir. */
function icsMetni(k) {
  const d = new Date(k.an), y = x => gunNo(x).replace(/-/g, '') + 'T' + iki(x.getHours()) + iki(x.getMinutes()) + '00';
  const kacis = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const kural = { gun: 'FREQ=DAILY', haftaici: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', hafta: 'FREQ=WEEKLY', yil: 'FREQ=YEARLY',
    ay: d.getDate() > 28 ? 'FREQ=MONTHLY;BYMONTHDAY=' + Array.from({ length: d.getDate() - 27 }, (_, i) => 28 + i).join(',') + ';BYSETPOS=-1' : 'FREQ=MONTHLY' }[k.tekrar];
  const satirlar = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sihirli Takvim//TR', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:' + k.id + '@sihirli-takvim',
    'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + y(d), 'DTEND:' + y(new Date(k.an + 15 * DK)), 'SUMMARY:' + kacis(k.metin), kural && 'RRULE:' + kural,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + kacis(k.metin), 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean);
  const kod = new TextEncoder();
  return satirlar.map(s => { // satırlar 75 baytı aşmamalı
    let c = '', n = 0;
    for (const h of s) { const b = kod.encode(h).length; if (n + b > 73) { c += '\r\n '; n = 1; } c += h; n += b; }
    return c;
  }).join('\r\n') + '\r\n';
}
function aktarDugme(k) {
  const metin = icsMetni(k), a = el('a', { className: 'dugme tam' }, 'Telefonun takvimine de ekle');
  if (navigator.serviceWorker && navigator.serviceWorker.controller)
    a.href = 'hatirlatma.ics?d=' + encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(metin))));
  else { a.href = URL.createObjectURL(new Blob([metin], { type: 'text/calendar' })); a.download = 'hatirlatma.ics'; }
  return a;
}

/* ---------- Eklendi kartı ---------- */
let onaySure = 0;
const onayKapat = () => { clearTimeout(onaySure); $('onay').hidden = true; };
function bilgi(baslik, alt, dugmeler, ek) {
  onayKapat();
  const p = el('p', {}); p.append(...[].concat(alt));
  $('onay').replaceChildren(el('h3', {}, baslik), p, el('div', { className: 'sira' }, ...dugmeler.map(([t, f, c]) => el('button', { type: 'button', className: 'dugme ' + (c || ''), tikla: () => { onayKapat(); f(); } }, t)), ek));
  $('onay').hidden = false;
  onaySure = setTimeout(onayKapat, 14000);
}
function ekle(k) {
  const eski = kayitlar.find(x => x.id === k.id);
  yeniId = k.id;
  const tamam = kaydet(k), d = new Date(k.sonraki);
  git(d, true);
  if (!tamam) { bilgi('Kaydedilemedi', 'Tarayıcı bu cihaza kayıt yapmaya izin vermiyor. Özel sekmedeyseniz normal sekmede açın.', [['Tamam', () => {}, 'ana']]); return; }
  bilgi(k.metin, [el('b', {}, yakinYaz(d) + ' ' + saatYaz(d)), k.tekrar ? ', ' + TEKRAR[k.tekrar].toLocaleLowerCase('tr-TR') : ''], [
    ['Tamam', () => {}, 'ana'], ['Düzenle', () => duzenAc(k)], ['Geri al', () => { sil(k.id); if (eski) kaydet(eski); }]], aktarDugme(k));
}

/* ---------- Sesle ekleme ---------- */
const Tanima = window.SpeechRecognition || window.webkitSpeechRecognition;
let tanima = null, sessizlik = 0;
const ORNEK = '“23 Kasım saat 10:00\'da bana çiçek almam gerektiğini hatırlat”';

function dinleGorunum(yazarak) {
  onayKapat();
  document.documentElement.dataset.mod = document.body.dataset.mod = 'dinle';
  document.documentElement.classList.toggle('yazarak', yazarak);
  $('dinle').hidden = false; $('yazForm').hidden = !yazarak; $('yazAc').hidden = yazarak;
  kure.hedef = yazarak ? 0 : .45;
  $('mikrofon').setAttribute('aria-label', yazarak ? 'Sesle söyle' : 'Dinlemeyi bitir');
}
function dinleBitir() {
  clearTimeout(sessizlik);
  if (tanima) { const t = tanima; tanima = null; t.onresult = t.onerror = t.onend = null; try { t.abort(); } catch (e) { /* zaten durmuş */ } }
  delete document.documentElement.dataset.mod; document.body.dataset.mod = 'takvim';
  document.documentElement.classList.remove('yazarak');
  $('dinle').hidden = true; kure.hedef = 0;
  $('mikrofon').setAttribute('aria-label', 'Sesle hatırlatma ekle');
}
function yazarak(neden) {
  if (tanima) { const t = tanima; tanima = null; t.onresult = t.onerror = t.onend = null; try { t.abort(); } catch (e) { /* zaten durmuş */ } }
  clearTimeout(sessizlik);
  dinleGorunum(true);
  $('duyulan').textContent = '';
  $('dinleIpucu').textContent = neden || 'Örnek: ' + ORNEK;
  $('yazAlan').focus();
}
function dinle() {
  if (!Tanima) { yazarak('Bu tarayıcı konuşmayı yazıya çeviremiyor. Klavyenin mikrofon tuşuyla söyleyebilir ya da yazabilirsiniz.'); return; }
  dinleGorunum(false);
  $('duyulan').textContent = 'Dinliyorum'; $('dinleIpucu').textContent = ORNEK;
  if (navigator.audioSession) try { navigator.audioSession.type = 'auto'; } catch (e) { /* desteklenmiyor */ }
  const t = tanima = new Tanima();
  let metin = '', hata = '';
  t.lang = 'tr-TR'; t.interimResults = true; t.continuous = true; t.maxAlternatives = 1;
  const durdur = () => { try { t.stop(); } catch (e) { /* zaten durmuş */ } sessizlik = setTimeout(() => t.onend && t.onend(), 1200); };
  const bekle = ms => { clearTimeout(sessizlik); sessizlik = setTimeout(durdur, ms); };
  t.durdur = () => { clearTimeout(sessizlik); durdur(); };
  t.onresult = e => {
    metin = Array.from(e.results, r => r[0].transcript.trim()).join(' ').trim();
    if (!metin) return;
    $('duyulan').textContent = metin; $('dinleIpucu').textContent = '';
    kure.guc = Math.min(1, kure.guc + .4);
    bekle(/(hatırlat|uyar)\S*$/i.test(metin) ? 1100 : 2300);
  };
  t.onerror = e => { hata = e.error; };
  t.onend = () => {
    clearTimeout(sessizlik);
    if (tanima !== t) return;
    if (metin) { dinleBitir(); isle(metin); return; }
    if (hata === 'not-allowed' || hata === 'service-not-allowed') yazarak('Mikrofona ya da dikteye izin verilmedi. iPhone\'da Ayarlar, Genel, Klavye bölümünden Dikte\'yi açın. Şimdilik yazabilirsiniz.');
    else if (hata === 'network') yazarak('Konuşmayı yazıya çevirmek için internet gerekiyor. Şimdilik yazabilirsiniz.');
    else if (hata && hata !== 'no-speech' && hata !== 'aborted') yazarak('Mikrofon şu anda kullanılamıyor. Yazarak ekleyebilirsiniz.');
    else { tanima = null; kure.hedef = 0; $('duyulan').textContent = 'Sizi duyamadım'; $('dinleIpucu').textContent = 'Yeniden denemek için küreye dokunun.'; }
  };
  try { t.start(); bekle(9000); } catch (e) { yazarak('Mikrofon başlatılamadı. Yazarak ekleyebilirsiniz.'); }
}
function isle(metin) {
  const c = cozumle(metin, new Date());
  if (c.gecmis) duzenAc({ metin: c.metin, an: +c.tarih, tekrar: c.tekrar }, 'Söylediğiniz zaman geçmişte kalıyor. İleri bir zaman seçin.');
  else if (!c.tarih) duzenAc({ metin: c.metin, an: 0, tekrar: '' }, 'Cümlede geçerli bir tarih ya da saat bulamadım. Ne zaman hatırlatayım?');
  else if (!c.metin) duzenAc({ metin: '', an: +c.tarih, tekrar: c.tekrar }, 'Zamanı anladım. Neyi hatırlatayım?');
  else ekle({ id: yeniNo(), metin: c.metin, an: +c.tarih, tekrar: c.tekrar });
}
$('mikrofon').addEventListener('click', () => tanima ? tanima.durdur() : dinle());
$('dinleKapat').addEventListener('click', dinleBitir);
$('yazAc').addEventListener('click', () => yazarak());
$('yazForm').addEventListener('submit', e => {
  e.preventDefault();
  const m = $('yazAlan').value.trim();
  if (!m) return;
  $('yazAlan').value = ''; $('yazAlan').blur(); dinleBitir(); isle(m);
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dinle').hidden) dinleBitir(); });

/* ---------- Zil ----------
   Telefon çalar gibi: iki kısa çalış, sonra kısa bir ara. Ses burada üretilir. */
function wav(sn, uret) {
  const hiz = 22050, n = Math.round(sn * hiz), v = new DataView(new ArrayBuffer(44 + n * 2));
  const yazi = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  yazi(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); yazi(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, hiz, true); v.setUint32(28, hiz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); yazi(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, uret(i / hiz))) * 32000, true);
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
}
const NOTA = [659.26, 830.61, 987.77, 1318.51, 987.77, 1318.51, 1661.22, 1318.51]; // çınlayan üst ses
function zilSesi(t) {
  let s = 0;
  for (const bas of [0, 1.35]) {
    const x = t - bas;
    if (x < 0 || x > 1.3) continue;
    const zarf = Math.min(1, x / .01) * (x > .95 ? Math.exp(-(x - .95) * 9) : 1), tr = Math.sin(2 * Math.PI * 20 * x) > 0;
    const f = tr ? 1046.5 : 1318.5; // iki çanlı telefon zili
    s += zarf * .3 * (Math.sin(2 * Math.PI * f * x) + .45 * Math.sin(2 * Math.PI * f * 2 * x) + .2 * Math.sin(2 * Math.PI * f * 3.01 * x));
    for (let i = 0; i < NOTA.length; i++) { const y = x - i * .13; if (y > 0) s += .22 * Math.exp(-y * 9) * Math.sin(2 * Math.PI * NOTA[i] * y) * Math.min(1, y / .004); }
  }
  return s;
}
const ses = new Audio(); ses.preload = 'auto'; ses.setAttribute('playsinline', '');
let sessiz = null, zil = null, sesAcik = false;
// Telefonlar sesi ancak bir dokunuştan sonra çaldırır; ilk dokunuşta aynı oynatıcı sessizce açılır.
function sesAc() {
  if (sesAcik || calan) return;
  sessiz = sessiz || wav(.1, () => 0);
  ses.loop = false; ses.src = sessiz;
  ses.play().then(() => { sesAcik = true; }, () => {});
}
addEventListener('click', sesAc, true);
function zilCal() {
  if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch (e) { /* desteklenmiyor */ }
  zil = zil || wav(3.9, zilSesi);
  if (ses.src !== zil) ses.src = zil;
  ses.loop = true; ses.volume = 1;
  ses.play().then(() => { sesAcik = true; $('calSes').hidden = true; }, () => { if (calan) $('calSes').hidden = false; });
}
function zilSus() {
  ses.pause();
  if (navigator.audioSession) try { navigator.audioSession.type = 'auto'; } catch (e) { /* desteklenmiyor */ }
  if (navigator.vibrate) navigator.vibrate(0);
}

/* ---------- Çalan hatırlatma ---------- */
let calan = null, titresim = 0;
function sigdir() { // harfleri ekrana sığan en büyük boya getirir
  const h = $('calMesaj');
  let az = 26, cok = Math.min(innerWidth * .24, 190);
  const olc = b => { h.style.fontSize = b + 'px'; return h.scrollHeight <= h.clientHeight + 1 && h.scrollWidth <= h.clientWidth + 1; };
  for (let i = 0; i < 9; i++) { const o = (az + cok) / 2; if (olc(o)) az = o; else cok = o; }
  h.style.fontSize = az + 'px';
}
function cal(k) {
  calan = k;
  if (!$('dinle').hidden) dinleBitir();
  const an = new Date(calmaAni(k)), gec = Date.now() - an > 2 * DK;
  $('calZaman').textContent = (gec ? 'Kaçırdınız: ' : '') + yakinZaman(an);
  $('calMesaj').replaceChildren(el('span', {}, k.metin.toLocaleUpperCase('tr-TR')));
  $('calSes').hidden = true;
  if (!$('cal').open) $('cal').showModal();
  $('calMesaj').tabIndex = -1; $('calMesaj').focus();
  sigdir();
  calKure.hedef = .8; calKure.basla(); kure.dur();
  zilCal();
  if (navigator.vibrate) { const v = () => navigator.vibrate([500, 200, 500]); v(); clearInterval(titresim); titresim = setInterval(v, 2600); }
}
const yakinZaman = d => (gunNo(d) === gunNo(new Date()) ? '' : yakinYaz(d) + ' ') + saatYaz(d);
function calBitir(ertele) {
  const k = calan && kayitlar.find(x => x.id === calan.id);
  if (k) {
    if (ertele) k.ertele = Date.now() + 10 * DK;
    else { k.ertele = null; if (k.tekrar) { k.sonraki = sonrakiAn(k, Date.now()); k.bitti = !k.sonraki; } else k.bitti = true; }
    yaz(); cizKayit();
  }
  calan = null; clearInterval(titresim); zilSus();
  calKure.dur(); $('cal').close();
  if (document.visibilityState === 'visible') kure.basla();
  denetle();
}
$('calTamam').addEventListener('click', () => calBitir(false));
$('calErtele').addEventListener('click', () => calBitir(true));
$('cal').addEventListener('cancel', e => e.preventDefault());
$('cal').addEventListener('close', () => { if (calan) $('cal').showModal(); });
$('cal').addEventListener('click', () => { if (calan && ses.paused) zilCal(); });
addEventListener('resize', () => { if (calan) sigdir(); });

let zamanlayici = 0;
function denetle() {
  clearTimeout(zamanlayici);
  const simdi = Date.now();
  if (+gunBas(new Date()) !== +bugun) { bugun = gunBas(new Date()); bugunYaz(); cizKayit(); }
  if ($('nobet').open) nobetYaz();
  if (!calan) {
    const k = kayitlar.filter(x => calmaAni(x) <= simdi).sort((a, b) => calmaAni(a) - calmaAni(b))[0];
    if (k) cal(k);
  }
  zamanlayici = setTimeout(denetle, 1000 - Date.now() % 1000 + 5);
}

/* ---------- Başucu modu: ekran açık kalır, zil kesin çalar ---------- */
let kilit = null;
async function kilitAl() {
  try { kilit = await navigator.wakeLock.request('screen'); return true; } catch (e) { return false; }
}
function nobetYaz() {
  const d = new Date();
  $('nobetSaat').textContent = saatYaz(d); $('nobetGun').textContent = tarihYaz(d);
  const k = kayitlar.filter(x => calmaAni(x) < Infinity).sort((a, b) => calmaAni(a) - calmaAni(b))[0];
  const an = k && new Date(calmaAni(k));
  $('nobetSira').replaceChildren(...(k ? [yakinYaz(an) + ' ' + saatYaz(an), el('b', {}, k.metin)] : ['Bekleyen hatırlatma yok']));
}
$('nobetDugme').addEventListener('click', async () => {
  onayKapat(); nobetYaz(); $('nobet').showModal(); kure.dur();
  if (!await kilitAl() && $('nobet').open) $('nobetGun').textContent = 'Bu cihaz ekranı açık tutamıyor. Otomatik kilidi kapatın.';
});
$('nobetKapat').addEventListener('click', () => $('nobet').close());
$('nobet').addEventListener('close', () => { if (kilit) kilit.release().catch(() => {}); kilit = null; if (!calan) kure.basla(); });

/* ---------- Başlangıç ---------- */
const kure = kureOlustur($('kure')), calKure = kureOlustur($('calKure'));
kureler.push(kure, calKure);
for (let i = -12; i <= 18; i++) { const d = new Date(bugun.getFullYear(), bugun.getMonth() + i, 1); $('aylar').append(ayCiz(d.getFullYear(), d.getMonth())); }
bugunYaz(); cizKayit();
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
git(bugun); kaydirildi();
let bekleyen = 0;
addEventListener('scroll', () => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; kaydirildi(); }); }, { passive: true });
$('aylar').addEventListener('click', e => { const b = e.target.closest('.gun'); if (b) gunAc(gunden(b.dataset.g)); });
$('bugunDugme').addEventListener('click', () => git(bugun, true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { kure.dur(); return; }
  if ($('nobet').open) kilitAl(); else if (!calan) kure.basla();
  if (calan) zilCal();
  denetle();
});
addEventListener('storage', e => { if (e.key === DEPO) { oku(); cizKayit(); if (calan) { const k = kayitlar.find(x => x.id === calan.id); if (!k || calmaAni(k) > Date.now()) calBitirSessiz(); } } });
function calBitirSessiz() { calan = null; clearInterval(titresim); zilSus(); calKure.dur(); $('cal').close(); kure.basla(); } // başka sekmede kapatıldı
kure.basla();
denetle();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
