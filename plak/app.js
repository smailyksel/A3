'use strict';
const SURUM_NO = 6; // sw.js içindeki SURUM ve index.html içindeki ?v= ile birlikte artırılır
const $ = s => document.querySelector(s);
const mod = (a, n) => ((a % n) + n) % n;

/* Plak renkleri: gövde, kenar, etiket. Her geçişte bir sonrakine ilerlenir;
   yan yana gelenler birbirinden belirgin biçimde farklıdır. */
const RENKLER = [
  ['#43207c', '#221043', '#a987ec'], ['#0f5563', '#062a33', '#5cc3cd'], ['#6b1637', '#350819', '#ec7f9f'],
  ['#17523a', '#08291c', '#69c79c'], ['#6d3814', '#361a07', '#eba566'], ['#1f4596', '#0f2350', '#85acf5'],
  ['#6b1a6a', '#350b36', '#e283dc'], ['#5c5313', '#2c2707', '#d9cb63'], ['#7a2420', '#3b0f0d', '#f28d82'],
  ['#35505f', '#17262f', '#a5c3d3'],
];
const TURLER = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf', ogg: 'audio/ogg', opus: 'audio/ogg', mp4: 'audio/mp4', m4v: 'audio/mp4', mov: 'video/quicktime' };

/* Olay sayaçları: yalnızca bu cihazda durur, bilgi satırında gösterilir.
   Şarkıların hiç eklenmediği ile sonradan kaybolduğu durumu ayırır. */
let gunluk = {};
try { gunluk = JSON.parse(localStorage.getItem('plak-gunluk')) || {}; } catch { /* ilk açılış */ }
function say(ad, n = 1) {
  gunluk[ad] = (gunluk[ad] || 0) + n;
  try { localStorage.setItem('plak-gunluk', JSON.stringify(gunluk)); } catch { /* sayaç tutulamaz */ }
}

/* ---------- Depo ---------- */
let depo = null;
function depoAc() {
  return new Promise((coz, red) => {
    const i = indexedDB.open('plak', 1);
    i.onupgradeneeded = () => { i.result.createObjectStore('sarki', { keyPath: 'id' }); i.result.createObjectStore('ses'); };
    i.onsuccess = () => { i.result.onclose = () => { depo = null; }; coz(i.result); };
    i.onerror = () => red(i.error);
  });
}
/* iOS'ta depo, uygulama yeni açılmışken bazen hiç yanıt vermez; yeniden istenir. */
async function depoIste() {
  let son;
  for (const sure of [700, 1500, 3000, 6000]) {
    try { return await Promise.race([depoAc(), new Promise((_, red) => setTimeout(() => red(new Error('zaman aşımı')), sure))]); }
    catch (h) { son = h; await new Promise(c => setTimeout(c, 80)); }
  }
  throw son;
}
function depoHazir() {
  if (!depo) { const d = depo = depoIste(); d.catch(() => { if (depo === d) depo = null; }); }
  return depo;
}
async function islem(kip, is) {
  // strict: yazılan, uygulama hemen kapatılsa da diske inmiş olur
  const ayar = kip === 'readwrite' ? { durability: 'strict' } : {};
  let t;
  try { t = (await depoHazir()).transaction(['sarki', 'ses'], kip, ayar); }
  catch { depo = null; t = (await depoHazir()).transaction(['sarki', 'ses'], kip, ayar); } // arka planda bağlantı kopmuş olabilir
  const istek = is(t.objectStore('sarki'), t.objectStore('ses'));
  return new Promise((coz, red) => {
    t.oncomplete = () => coz(istek && istek.result);
    t.onabort = t.onerror = () => red(t.error);
  });
}
const yaz = async (s, ses) => {
  await islem('readwrite', (a, b) => { a.put(s); if (ses) b.put(ses, s.id); });
  if (ses) yedek.koy(s, ses);
};

/* Yedek: iPhone'da asıl depo kimi açılışlarda boş gelebildiği için her şarkının
   bir kopyası ayrı bir depoda (Cache Storage) durur; eksilen oradan tamamlanır.
   Adı "plak-" ile başlamaz, çünkü sw.js eski sürümleri o ada bakarak siler. */
const yedek = {
  ac: () => caches.open('muzik-plak'),
  yol: id => new URL(`yedek/${id}`, location.href).href,
  async koy({ kapak, ...s }, ses) {
    try {
      const { usage = 0, quota = Infinity } = await navigator.storage?.estimate?.() || {};
      if (usage + ses.byteLength > quota * .6) return;
      await (await this.ac()).put(this.yol(s.id), new Response(ses, { headers: { 'x-sarki': encodeURIComponent(JSON.stringify(s)) } }));
    } catch { /* yedek alınamazsa asıl depo yeter */ }
  },
  async sil(id) { try { await (await this.ac()).delete(this.yol(id)); } catch { /* yedek yoktur */ } },
  // Yanıt gelmezse açılış bekletilmez.
  async kimlikler() {
    const oku = async () => (await (await this.ac()).keys()).map(q => q.url.split('/').pop());
    try { return await Promise.race([oku(), new Promise((_, red) => setTimeout(red, 1500))]); } catch { return []; }
  },
  async al(id) {
    try {
      const y = await (await this.ac()).match(this.yol(id));
      return y && { s: JSON.parse(decodeURIComponent(y.headers.get('x-sarki'))), ses: await y.arrayBuffer() };
    } catch { return undefined; }
  },
};

/* ---------- Durum ---------- */
let acildi = false;     // kayıtlı durum okunmadan üstüne yazılmasın
let sarkilar = [];      // eklenme sırasıyla
let sira = [];          // çalma sırası (şarkı kimlikleri)
let yer = 0;            // sira içindeki konum
let renk = 0;           // her geçişte bir artar ya da azalır
let karisik = false;
let bekleyenSure = 0;   // açılışta kaldığı yerden sürdürmek için
const ses = new Audio();
ses.preload = 'auto';
const azHareket = matchMedia('(prefers-reduced-motion: reduce)');
const bul = id => sarkilar.find(s => s.id === id);
const simdiki = () => bul(sira[yer]);

function durumYaz() {
  if (!acildi) return;
  // liste: kapaksız kopya; açılışta depo beklenmeden ekrana gelir
  const liste = sarkilar.map(({ kapak, ...s }) => s);
  try { localStorage.setItem('plak', JSON.stringify({ liste, id: sira[yer], sira, renk, karisik, sure: ses.currentTime || bekleyenSure })); } catch { /* saklanamazsa baştan başlar */ }
}

/* ---------- Sahne: üç plak (önceki, çalan, sonraki) ---------- */
const sahne = $('#sahne');
sahne.innerHTML = [-1, 0, 1].map(() => '<div class="plak"><div class="gobek"><svg viewBox="0 0 74 74"><circle cx="37" cy="37" r="33.5" fill="none" stroke="#0a1230" stroke-opacity=".45" stroke-width=".7"/><text x="37" y="23.5" font-size="6.5" font-weight="800"></text><text x="37" y="57" font-size="4.8" font-weight="700"></text></svg><img alt="" hidden></div></div>').join('');
let plaklar = [...sahne.children];
const kapaklar = new Map();
function kapakAl(s) {
  if (!s?.kapak) return '';
  if (!kapaklar.has(s.id)) kapaklar.set(s.id, URL.createObjectURL(new Blob([s.kapak], { type: 'image/jpeg' })));
  return kapaklar.get(s.id);
}
const kisalt = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

function aralik() { const c = plaklar[0].offsetWidth, m = plaklar[0].offsetLeft + c / 2; return Math.max(c * 1.04, innerWidth - m + c / 2 + 30); }
function yerlestir(dx, gecis) {
  const ara = aralik();
  plaklar.forEach((p, k) => {
    const x = (k - 1) * ara + dx;
    p.style.transition = gecis ? 'transform .43s cubic-bezier(.3,.7,.3,1)' : 'none';
    p.style.transform = `translate3d(${x}px,0,0) rotate(${x / 16}deg)`;
  });
}
function etiketYaz(p, s) {
  const [ad, kim] = p.querySelectorAll('text'), img = p.querySelector('img'), u = kapakAl(s);
  ad.textContent = s ? kisalt(s.ad, 15) : '';
  kim.textContent = s ? kisalt(s.kim, 19) : '';
  if (u && img.getAttribute('src') !== u) img.src = u;
  img.hidden = !u;
}
function plaklariBoya() {
  plaklar.forEach((p, k) => {
    const no = mod(renk + k - 1, RENKLER.length);
    ['--a', '--k', '--b'].forEach((ad, i) => p.style.setProperty(ad, RENKLER[no][i]));
    etiketYaz(p, sira.length ? bul(sira[mod(yer + k - 1, sira.length)]) : null);
  });
  isikVer();
}
function isikVer() {
  const r = RENKLER[mod(renk, RENKLER.length)];
  $('.isik').style.setProperty('--hale', r[0]);
  $('.yay').style.setProperty('--b', r[2]);
}
/* ---------- Ses ---------- */
const adresler = new Map(); // şarkı kimliği -> blob adresi (yalnızca önceki, çalan, sonraki)
const yuklenen = new Map();
function adresAl(id) {
  if (adresler.has(id)) return Promise.resolve(adresler.get(id));
  if (!yuklenen.has(id)) {
    yuklenen.set(id, islem('readonly', (a, b) => b.get(id)).catch(() => undefined).then(async veri => {
      veri ||= (await yedek.al(id))?.ses;
      if (!veri) throw new Error('ses yok');
      const u = URL.createObjectURL(new Blob([veri], { type: bul(id)?.tur || 'audio/mpeg' }));
      adresler.set(id, u);
      return u;
    }).finally(() => yuklenen.delete(id)));
  }
  return yuklenen.get(id);
}
/* Komşular önceden hazırlanır: ekran kilitliyken şarkı bittiğinde sıradaki
   beklemeden başlamalı, yoksa iOS uygulamayı uyutur. */
function komsulariHazirla() {
  const n = sira.length;
  if (!n) return;
  const gerek = new Set([yer, yer + 1, yer - 1].map(i => sira[mod(i, n)]));
  for (const [id, u] of adresler) if (!gerek.has(id)) { URL.revokeObjectURL(u); adresler.delete(id); }
  gerek.forEach(id => adresAl(id).catch(() => {}));
}
let yukNo = 0, calIstendi = false;
function sesiKoy(cal) {
  const s = simdiki(), no = ++yukNo;
  if (!s) return;
  const koy = u => { ses.src = u; if (cal || calIstendi) oynat(); komsulariHazirla(); };
  if (adresler.has(s.id)) koy(adresler.get(s.id));
  else {
    ses.pause();
    adresAl(s.id).then(u => { if (no === yukNo) koy(u); }).catch(() => { if (no === yukNo) bildir(`“${s.ad}” okunamadı. Silip yeniden ekleyin.`); });
  }
}
function oynat() {
  calIstendi = !ses.src;
  if (ses.src) ses.play().catch(h => { if (h.name === 'NotAllowedError') bildir('Başlatmak için çal düğmesine dokunun.'); });
}
const calDur = () => { if (ses.paused) oynat(); else ses.pause(); };

/* ---------- Şarkı değiştirme ---------- */
let bekleyen = null, bekleyenYon = 0, tutma = null;
function gecisiBitir() {
  if (!bekleyen) return;
  clearTimeout(bekleyen);
  bekleyen = null;
  yerineKoy(bekleyenYon);
}
/* Gelen plak ortadaki olur, giden plak öbür yana geçip yeniden boyanır. */
function yerineKoy(yon) {
  if (yon > 0) plaklar.push(plaklar.shift());
  else plaklar.unshift(plaklar.pop());
  plaklariBoya();
  yerlestir(0, false);
}
function git(yon) {
  if (!sira.length) return;
  gecisiBitir();
  yer = mod(yer + yon, sira.length);
  renk += yon;
  bekleyenSure = 0;
  sesiKoy(true);
  yaziGuncelle();
  if (azHareket.matches || document.hidden) yerineKoy(yon);
  else {
    bekleyenYon = yon;
    bekleyen = setTimeout(gecisiBitir, 440);
    isikVer();
    yerlestir(-yon * aralik(), true);
  }
  durumYaz();
}
function sec(id) {
  const i = sira.indexOf(id);
  if (i < 0) return;
  if (i === yer) { oynat(); return; }
  gecisiBitir();
  yer = mod(i - 1, sira.length); // seçilen plak sağdan gelsin
  sagdakiniHazirla();
  git(1);
}
/* Listeden seçimde: sağdaki plak seçilen şarkı olur, ortadaki yerinde kalır. */
function sagdakiniHazirla() { etiketYaz(plaklar[2], bul(sira[mod(yer + 1, sira.length)])); }

/* Halkanın üstünde başlayıp halka boyunca giden hareket şarkıda ilerletir;
   öbür bütün yatay hareketler plağı iter. */
function halkaYeri(e) {
  const p = $('.halka').getBoundingClientRect(), x = e.clientX - p.left - p.width / 2, y = e.clientY - p.top - p.height / 2;
  return { x, y, uzak: Math.hypot(x, y) / (p.width / 2), oran: mod(Math.atan2(x, -y) / (2 * Math.PI), 1) };
}
sahne.addEventListener('pointerdown', e => {
  if (!sira.length || tutma || !e.isPrimary) return;
  gecisiBitir();
  const h = halkaYeri(e);
  tutma = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, h, belirsiz: h.uzak > .85 && h.uzak < 1.08, sar: false };
  sahne.setPointerCapture(e.pointerId);
});
sahne.addEventListener('pointermove', e => {
  if (!tutma || !e.isPrimary) return;
  tutma.dx = e.clientX - tutma.x;
  if (tutma.belirsiz) {
    const dy = e.clientY - tutma.y, yol = Math.hypot(tutma.dx, dy), { x, y } = tutma.h, r = Math.hypot(x, y);
    if (yol < 8) return;
    tutma.belirsiz = false;
    tutma.sar = Number.isFinite(ses.duration) && Math.abs(tutma.dx * -y + dy * x) / r / yol > .75;
    tutma.oran = tutma.h.oran;
  }
  if (tutma.sar) {
    const o = halkaYeri(e).oran, fark = mod(o - tutma.oran + .5, 1) - .5; // tepe noktasında başa ya da sona sıçramasın
    tutma.oran = o;
    tutma.konum = Math.max(0, Math.min(1, (tutma.konum ?? o - fark) + fark));
    cubuk.value = tutma.konum * 1000;
    cubuk.dispatchEvent(new Event('input'));
  } else yerlestir(tutma.dx, false);
});
function birak(e) {
  if (!tutma || !e.isPrimary) return;
  const { dx, t, sar, belirsiz } = tutma, hiz = Math.abs(dx) / Math.max(1, e.timeStamp - t);
  tutma = null;
  if (sar) cubuk.dispatchEvent(new Event('change'));
  else if (!belirsiz && e.type === 'pointerup' && (Math.abs(dx) > 70 || (Math.abs(dx) > 24 && hiz > .4))) git(dx < 0 ? 1 : -1);
  else yerlestir(0, !azHareket.matches);
}
sahne.addEventListener('pointerup', birak);
sahne.addEventListener('pointercancel', birak);
addEventListener('resize', () => { if (!tutma) { gecisiBitir(); yerlestir(0, false); } });

/* ---------- Yazılar ve süre ---------- */
const saat = t => { t = Math.floor(t || 0); const s = Math.floor(t / 3600), d = Math.floor(t / 60) % 60, sn = String(t % 60).padStart(2, '0'); return s ? `${s}:${String(d).padStart(2, '0')}:${sn}` : `${d}:${sn}`; };
const cubuk = $('#cubuk');
let suruyor = false;
function sureGuncelle() {
  const top = Number.isFinite(ses.duration) && ses.duration || simdiki()?.sure || 0;
  const t = suruyor ? cubuk.value / 1000 * top : bekleyenSure || ses.currentTime;
  if (!suruyor) cubuk.value = top ? t / top * 1000 : 0;
  const y = top ? t / top * 100 : 0;
  $('#yay').style.setProperty('--y', y);
  $('#yay').style.opacity = y > .1 ? 1 : 0;
  cubuk.setAttribute('aria-valuetext', `${saat(t)} / ${saat(top)}`);
  $('#gecen').textContent = saat(t);
  $('#toplam').textContent = saat(top);
}
function yaziGuncelle() {
  const s = simdiki();
  document.body.dataset.durum = s ? 'dolu' : 'bos';
  if (!s) { document.title = 'Plak'; if ('mediaSession' in navigator) navigator.mediaSession.metadata = null; return; }
  $('#ad').textContent = s.ad;
  $('#ad').classList.toggle('uzun', s.ad.length > 22);
  $('#kim').textContent = s.kim;
  $('#begen').setAttribute('aria-pressed', !!s.begeni);
  document.title = s.ad;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: s.ad, artist: s.kim, artwork: [s.kapak ? { src: kapakAl(s), sizes: '512x512', type: 'image/jpeg' } : { src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
  }
  sureGuncelle();
  if ($('#pencere').open) listeCiz();
}
cubuk.addEventListener('input', () => { suruyor = true; sureGuncelle(); });
cubuk.addEventListener('change', () => {
  suruyor = false;
  if (Number.isFinite(ses.duration)) { bekleyenSure = 0; ses.currentTime = cubuk.value / 1000 * ses.duration; }
  sureGuncelle();
});

function konumBildir() {
  if (!navigator.mediaSession?.setPositionState || !Number.isFinite(ses.duration)) return;
  try { navigator.mediaSession.setPositionState({ duration: ses.duration, position: Math.min(ses.currentTime, ses.duration), playbackRate: 1 }); } catch { /* desteklenmiyor */ }
}
let sonKayit = 0;
ses.addEventListener('timeupdate', () => {
  sureGuncelle();
  if (Math.abs(ses.currentTime - sonKayit) > 5) { sonKayit = ses.currentTime; durumYaz(); }
});
ses.addEventListener('loadedmetadata', () => {
  if (bekleyenSure) { if (bekleyenSure < ses.duration - 2) ses.currentTime = bekleyenSure; bekleyenSure = 0; }
  const s = simdiki();
  if (s && !s.sure && Number.isFinite(ses.duration)) { s.sure = ses.duration; yaz(s).catch(() => {}); }
  sureGuncelle();
  konumBildir();
});
ses.addEventListener('seeked', konumBildir);
function calmaDurumu() {
  const c = !ses.paused;
  document.body.toggleAttribute('data-caliyor', c);
  $('#cal').setAttribute('aria-label', c ? 'Duraklat' : 'Çal');
  $('#calSimge').setAttribute('href', c ? '#i-dur' : '#i-cal');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = c ? 'playing' : 'paused';
  konumBildir();
  durumYaz();
}
ses.addEventListener('play', calmaDurumu);
ses.addEventListener('pause', calmaDurumu);
ses.addEventListener('ended', () => git(1));
ses.addEventListener('error', () => {
  ses.pause();
  calmaDurumu();
  document.body.removeAttribute('data-caliyor');
  const s = simdiki();
  if (s && ses.src) bildir(`“${s.ad}” çalınamadı. Dosya bozuk, korumalı ya da biçimi desteklenmiyor.`);
});

$('#cal').onclick = calDur;
$('#ileri').onclick = () => git(1);
$('#begen').onclick = () => {
  const s = simdiki();
  s.begeni = !s.begeni;
  $('#begen').setAttribute('aria-pressed', s.begeni);
  yaz(s).catch(() => bildir('Beğeni kaydedilemedi.'));
  durumYaz();
};
$('#geri').onclick = () => git(-1);
if ('mediaSession' in navigator) {
  const tuslar = { play: oynat, pause: () => ses.pause(), nexttrack: () => git(1), previoustrack: () => git(-1), seekto: a => { ses.currentTime = a.seekTime; } };
  for (const [k, f] of Object.entries(tuslar)) try { navigator.mediaSession.setActionHandler(k, f); } catch { /* desteklenmiyor */ }
}
addEventListener('keydown', e => {
  if ($('#pencere').open || e.target.closest?.('button, input')) return;
  if (e.key === ' ') { e.preventDefault(); if (sira.length) calDur(); }
  else if (e.key === 'ArrowRight') git(1);
  else if (e.key === 'ArrowLeft') git(-1);
});
addEventListener('pagehide', durumYaz);

/* ---------- Bildirim ---------- */
let bildirimSaati;
function bildir(metin, geriAl) {
  const k = $('#bildirim'), d = k.querySelector('button');
  k.querySelector('span').textContent = metin;
  d.hidden = !geriAl;
  d.onclick = () => { kapat(); geriAl(); };
  const kapat = () => { if (k.matches(':popover-open')) k.hidePopover(); };
  clearTimeout(bildirimSaati);
  if (!k.showPopover) return;
  kapat();
  // Açık pencerenin dışındaki öğelere dokunulamaz; bildirim onun içine konur.
  ($('#pencere').open ? $('#pencere') : document.body).append(k);
  k.showPopover();
  bildirimSaati = setTimeout(kapat, 5500);
}

/* ---------- Dosya ekleme ---------- */
document.querySelectorAll('[data-ekle]').forEach(d => { d.onclick = () => { say('basma'); $('#sec').click(); }; });
$('#sec').addEventListener('change', async e => {
  const dosyalar = [...e.target.files];
  say('dosya', dosyalar.length);
  if (dosyalar.length) await ekle(dosyalar);
  e.target.value = ''; // okuma bitmeden boşaltılırsa seçilen dosyalar kapanabilir
});
function karistir(dizi) {
  for (let i = dizi.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [dizi[i], dizi[j]] = [dizi[j], dizi[i]]; }
  return dizi;
}
/* Kapak kare kırpılır ve küçültülür; plağın etiketine ve kilit ekranına konur. */
async function kareKirp(kaynak, en, boy) {
  const k = Math.min(en, boy), t = document.createElement('canvas');
  t.width = t.height = 512;
  t.getContext('2d').drawImage(kaynak, (en - k) / 2, (boy - k) / 2, k, k, 0, 0, 512, 512);
  const b = await new Promise(c => t.toBlob(c, 'image/jpeg', .86));
  return b ? b.arrayBuffer() : undefined;
}
async function kapakHazirla(ham) {
  if (!ham) return undefined;
  const u = URL.createObjectURL(new Blob([ham]));
  try {
    const i = new Image();
    i.src = u;
    await i.decode();
    return await kareKirp(i, i.naturalWidth, i.naturalHeight);
  } catch { return undefined; } finally { URL.revokeObjectURL(u); }
}
/* Video dosyasının yalnızca sesi çalınır; içinden alınan tek kare kapak olur.
   Kare dört saniyede alınamazsa şarkı kapaksız eklenir. */
async function videodanKapak(dosya) {
  const v = document.createElement('video'), u = URL.createObjectURL(dosya);
  const bekle = ad => new Promise((coz, red) => {
    v.addEventListener(ad, coz, { once: true });
    v.addEventListener('error', red, { once: true });
    setTimeout(red, 4000);
  });
  try {
    v.muted = v.playsInline = true;
    v.preload = 'auto';
    const hazir = bekle('loadedmetadata');
    v.src = u;
    v.load();
    await hazir;
    if (!v.videoWidth) return undefined;
    const sarildi = bekle('seeked');
    v.currentTime = Math.min(1, v.duration / 4 || 0) || .01;
    await sarildi;
    if (v.readyState < 2) await bekle('loadeddata');
    return await kareKirp(v, v.videoWidth, v.videoHeight);
  } catch { return undefined; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
}
let ekleniyor = false;
async function ekle(dosyalar) {
  ekleniyor = true;
  navigator.storage?.persist?.().then(bilgiYaz).catch(() => {});
  try { await dosyalariEkle(dosyalar); } finally { ekleniyor = false; }
}
async function dosyalariEkle(dosyalar) {
  const ilk = !sira.length, yeni = [], videolar = [], olmayan = [];
  let ayni = 0, dolu = false;
  if (dosyalar.length > 1) bildir(`${dosyalar.length} dosya ekleniyor…`);
  for (const d of dosyalar) {
    const uz = d.name.split('.').pop().toLowerCase();
    if (!/^(audio|video)\//.test(d.type) && !TURLER[uz]) { olmayan.push(`“${kisalt(d.name, 28)}” ses ya da video dosyası değil.`); continue; }
    if (sarkilar.some(s => s.dosya === d.name && s.boy === d.size)) { ayni++; continue; }
    try {
      const veri = await d.arrayBuffer();
      const e = etiketOku(veri, d.name);
      e.kapak = await kapakHazirla(e.kapak);
      const s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ...e, dosya: d.name, boy: d.size, tur: TURLER[uz] || d.type, no: (sarkilar.at(-1)?.no ?? 0) + 1 };
      await yaz(s, veri);
      // Yazıldı denen şarkı geri okunarak doğrulanır.
      if ((await islem('readonly', (a, b) => b.get(s.id)))?.byteLength !== d.size) throw new DOMException('', 'KayıtTutmadı');
      say('eklenen');
      sarkilar.push(s);
      yeni.push(s.id);
      if (!s.kapak && (d.type.startsWith('video/') || /^(mp4|m4v|mov)$/.test(uz))) videolar.push([s, d]);
    } catch (h) {
      say('hata');
      if (h?.name === 'QuotaExceededError') { dolu = true; break; }
      olmayan.push(`“${kisalt(d.name, 28)}” okunamadı (${h?.name || 'hata'}).`);
    }
  }
  if (yeni.length) {
    sira.push(...(karisik ? karistir([...yeni]) : yeni));
    if (ilk) { yer = 0; sesiKoy(false); }
    gecisiBitir();
    plaklariBoya();
    komsulariHazirla();
    bilgiYaz();
    durumYaz();
  }
  yaziGuncelle();
  if ($('#pencere').open) listeCiz();
  bildir([yeni.length && `${yeni.length} şarkı eklendi.`, ayni && `${ayni} şarkı zaten vardı.`, olmayan[0], olmayan.length > 1 && `${olmayan.length - 1} dosya daha eklenemedi.`, dolu && 'Cihazda yer kalmadığı için ekleme durdu.'].filter(Boolean).join(' '));
  // Kapak karesi sonradan aranır; alınamazsa şarkı yine de eklenmiş olur.
  for (const [s, d] of videolar) {
    const kapak = await videodanKapak(d);
    if (!kapak || !bul(s.id)) continue;
    s.kapak = kapak;
    await yaz(s).catch(() => {});
    if (!bekleyen) plaklariBoya();
    if (s === simdiki()) yaziGuncelle();
  }
}

/* ---------- Liste ---------- */
let suz = false;
function listeCiz() {
  const l = $('#liste'), kay = l.scrollTop;
  const goster = sira.filter(id => !suz || bul(id).begeni);
  if (!goster.length) {
    const li = document.createElement('li');
    li.className = 'yok';
    li.textContent = 'Henüz beğendiğin şarkı yok. Çalarken kalbe dokun.';
    l.replaceChildren(li);
    return;
  }
  l.replaceChildren(...goster.map(id => {
    const s = bul(id), i = sira.indexOf(id), li = document.createElement('li');
    li.innerHTML = '<button type="button" class="satir"><span></span><span class="alt"></span></button><button type="button" class="sil"><svg viewBox="0 0 24 24"><use href="#i-kapat"/></svg></button>';
    const [b, x] = li.children;
    b.children[0].textContent = s.ad;
    b.children[0].classList.toggle('ad-sevilen', !!s.begeni);
    b.children[1].textContent = [s.kim, s.sure && saat(s.sure)].filter(Boolean).join(' · ');
    if (i === yer) b.setAttribute('aria-current', 'true');
    b.onclick = () => { $('#pencere').close(); sec(id); };
    x.setAttribute('aria-label', `${s.ad} şarkısını sil`);
    x.onclick = () => sil(id);
    return li;
  }));
  l.scrollTop = kay;
}
async function sil(id) {
  const s = bul(id), i = sira.indexOf(id);
  if (i < 0) return;
  const caliyordu = !ses.paused, buydu = i === yer;
  let veri;
  try {
    veri = await islem('readonly', (a, b) => b.get(id));
    await islem('readwrite', (a, b) => { a.delete(id); b.delete(id); });
    await yedek.sil(id);
    say('silinen');
  } catch { bildir('Şarkı silinemedi.'); return; }
  gecisiBitir();
  sarkilar = sarkilar.filter(q => q !== s);
  sira.splice(i, 1);
  if (i < yer) yer--;
  if (yer >= sira.length) yer = 0;
  if (buydu) {
    renk++;
    bekleyenSure = 0;
    if (sira.length) sesiKoy(caliyordu);
    else { yukNo++; ses.pause(); ses.removeAttribute('src'); ses.load(); }
  }
  tazele();
  if (!sira.length) $('#pencere').close();
  bildir(`“${kisalt(s.ad, 24)}” silindi.`, async () => {
    try { await yaz(s, veri); } catch { bildir('Şarkı geri alınamadı.'); return; }
    sarkilar.push(s);
    sarkilar.sort((a, b) => a.no - b.no);
    const k = Math.min(i, sira.length), bostu = !sira.length;
    sira.splice(k, 0, id);
    if (bostu) { yer = 0; sesiKoy(false); } else if (k <= yer) yer++;
    tazele();
  });
}
function tazele() {
  gecisiBitir();
  plaklariBoya();
  yaziGuncelle();
  komsulariHazirla();
  if ($('#pencere').open) listeCiz();
  durumYaz();
}
$('#karistir').onclick = () => {
  karisik = !karisik;
  const id = sira[yer], hepsi = sarkilar.map(s => s.id);
  if (karisik) { sira = [id, ...karistir(hepsi.filter(q => q !== id))]; yer = 0; }
  else { sira = hepsi; yer = sira.indexOf(id); }
  $('#karistir').setAttribute('aria-pressed', karisik);
  tazele();
  bildir(karisik ? 'Karışık çalma açık.' : 'Şarkılar eklenme sırasıyla çalacak.');
};
$('#begenilenler').onclick = () => { suz = !suz; $('#begenilenler').setAttribute('aria-pressed', suz); listeCiz(); };
$('#listeAc').onclick = () => { listeCiz(); $('#pencere').showModal(); $('#liste [aria-current]')?.scrollIntoView({ block: 'center' }); };
$('#pencere').addEventListener('close', () => {
  const k = $('#bildirim'), acik = k.matches(':popover-open');
  document.body.append(k);
  if (acik) k.showPopover();
});
$('#listeKapat').onclick = () => $('#pencere').close();
$('#pencere').addEventListener('click', e => { if (e.target === e.currentTarget) { const r = e.target.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom) e.target.close(); } });

/* ---------- Açılış ---------- */
/* Yedeği olmayan (eski sürümde eklenmiş) şarkılar sırayla yedeklenir. */
async function yedekleriTamamla() {
  const olan = new Set(await yedek.kimlikler());
  for (const s of [...sarkilar]) {
    if (olan.has(s.id)) continue;
    const ses = await islem('readonly', (a, b) => b.get(s.id)).catch(() => undefined);
    if (ses && bul(s.id)) await yedek.koy(s, ses);
  }
  bilgiYaz();
}
/* Bilgi satırı: sorun olduğunda tek ekran görüntüsünden nedeni anlaşılsın. */
let kurtarilan = 0, acilis = 1;
try { acilis = (+localStorage.getItem('plak-acilis') || 0) + 1; localStorage.setItem('plak-acilis', acilis); } catch { acilis = 0; }
async function bilgiYaz() {
  const [kalici, alan, y] = await Promise.all([
    navigator.storage?.persisted?.().catch(() => null), navigator.storage?.estimate?.().catch(() => null), yedek.kimlikler()]);
  const ekran = navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'ana ekran' : 'tarayıcı';
  const metin = [`Sürüm ${SURUM_NO}`, ekran, `açılış ${acilis}`, `şarkı ${sarkilar.length}`, `yedek ${y.length}`,
    kurtarilan && `kurtarılan ${kurtarilan}`, `kalıcı ${kalici ? 'evet' : 'hayır'}`, alan && `${Math.round((alan.usage || 0) / 1e6)} MB`,
    ...['basma', 'dosya', 'eklenen', 'hata', 'silinen', 'kayıp'].map(ad => `${ad} ${gunluk[ad] || 0}`)].filter(Boolean).join(' · ');
  document.querySelectorAll('[data-bilgi]').forEach(p => { p.textContent = metin; });
}
function sirayiKur(kayitli, id) {
  const var_ = new Set(sarkilar.map(s => s.id));
  sira = kayitli.filter(q => var_.has(q));
  sarkilar.forEach(s => { if (!sira.includes(s.id)) sira.push(s.id); });
  yer = Math.max(0, sira.indexOf(id));
}
(async () => {
  let k = {};
  try { k = JSON.parse(localStorage.getItem('plak')) || {}; } catch { /* ilk açılış */ }
  sarkilar = k.liste || [];
  renk = k.renk || 0;
  karisik = !!k.karisik;
  sirayiKur(k.sira || [], k.id);
  if (sira.length && sira[yer] === k.id) bekleyenSure = k.sure || 0;
  $('#karistir').setAttribute('aria-pressed', karisik);
  plaklariBoya();
  yerlestir(0, false);
  const hemen = sira.length > 0;
  if (hemen) { acildi = true; yaziGuncelle(); sesiKoy(false); }

  let kayitlar;
  const oku = async () => {
    kayitlar = await islem('readonly', a => a.getAll());
    // Daha önce şarkı vardıysa boş yanıta hemen inanılmaz; depo yeniden açılıp bakılır.
    for (let i = 0; i < 3 && !kayitlar.length && (k.liste?.length || k.sira?.length); i++) {
      try { (await depo)?.close(); } catch { /* zaten kapalı */ }
      depo = null;
      await new Promise(c => setTimeout(c, 250));
      kayitlar = await islem('readonly', a => a.getAll());
    }
    const var_ = new Set(kayitlar.map(s => s.id));
    for (const id of await yedek.kimlikler()) {
      if (var_.has(id)) continue;
      const y = await yedek.al(id);
      if (!y) continue;
      const s = { ...y.s, kapak: await kapakHazirla(etiketOku(y.ses, y.s.dosya).kapak) };
      kayitlar.push(s);
      kurtarilan++;
      islem('readwrite', (a, b) => { a.put(s); b.put(y.ses, id); }).catch(() => {});
    }
  };
  try { await oku(); } catch {
    try { await oku(); } catch {
      // Şarkılar silinmiş gibi boş ekran gösterilmez.
      bilgiYaz();
      bildir('Şarkılar şu an okunamıyor. Uygulamayı kapatıp yeniden açın.');
      return;
    }
  }
  const gelen = new Map(kayitlar.map(s => [s.id, s])), onceki = new Set((k.liste || []).map(s => s.id)), eskiId = sira[yer];
  sarkilar.forEach(s => { if (gelen.has(s.id)) s.kapak = gelen.get(s.id).kapak; });
  const kalan = sarkilar.filter(s => gelen.has(s.id) || !onceki.has(s.id)); // bu arada eklenenler kalır
  const eksik = kayitlar.filter(s => !bul(s.id));
  if (kalan.length < sarkilar.length) say('kayıp', sarkilar.length - kalan.length);
  const degisti = eksik.length || kalan.length !== sarkilar.length;
  if (degisti) {
    sarkilar = [...kalan, ...eksik].sort((a, b) => a.no - b.no);
    sirayiKur(hemen ? sira : k.sira || [], hemen ? eskiId : k.id);
    if (!hemen && sira[yer] === k.id) bekleyenSure = k.sure || 0;
  }
  acildi = true;
  if (!bekleyen) plaklariBoya();
  bilgiYaz();
  setTimeout(yedekleriTamamla, 4000);
  yaziGuncelle();
  if (sira.length && sira[yer] !== (hemen ? eskiId : null)) sesiKoy(false);
  durumYaz();
})();

if ('serviceWorker' in navigator) {
  const eskiVardi = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(k => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) k.update().catch(() => {}); });
  }).catch(() => {});
  // Yeni sürüm gelince, müzik çalmıyorsa hemen ona geçilir.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (eskiVardi && ses.paused && !ekleniyor && !$('#pencere').open) { durumYaz(); location.reload(); }
  });
}
