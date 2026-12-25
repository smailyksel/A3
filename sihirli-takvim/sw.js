/* Sihirli Takvim: çevrimdışı çalışma.
   Uygulama dosyaları ilk açılışta cihaza alınır. İnternet varken dosyaların
   güncel hali indirilir, yokken cihazdaki kopya kullanılır. Hatırlatmalar burada
   değil, uygulamanın kendi deposunda durur.
   Dosyalarda değişiklik yapıldığında SURUM artırılmalıdır. */

const SURUM = 'sihirli-takvim-v1';

const DOSYALAR = [
  './',
  'index.html',
  'app.css',
  'cozumle.js',
  'kure.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];

const KAPSAM = new URL('./', self.location).pathname;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SURUM).then(c => c.addAll(DOSYALAR.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(adlar => Promise.all(adlar.filter(a => a.startsWith('sihirli-takvim-') && a !== SURUM).map(a => caches.delete(a))))
      .then(() => self.clients.claim())
  );
});

function sakla(istek, yanit) {
  if (yanit && yanit.ok && yanit.type === 'basic') {
    const kopya = yanit.clone();
    caches.open(SURUM).then(c => c.put(istek, kopya)).catch(() => {});
  }
  return yanit;
}

// Önce ağ; üç saniyede yanıt gelmezse ya da ağ yoksa cihazdaki kopya.
function agOnce(istek, yedek) {
  const kopya = () => caches.match(istek, { ignoreSearch: true }).then(y => y || (yedek ? caches.match(yedek) : undefined));
  return new Promise(coz => {
    let bitti = false;
    const sure = setTimeout(() => {
      kopya().then(y => { if (y && !bitti) { bitti = true; coz(y); } });
    }, 3000);
    fetch(istek).then(y => {
      clearTimeout(sure);
      sakla(istek, y);
      if (!bitti) { bitti = true; coz(y); }
    }).catch(() => {
      clearTimeout(sure);
      kopya().then(y => { if (!bitti) { bitti = true; coz(y || Response.error()); } });
    });
  });
}

function kopyaOnce(istek) {
  return caches.match(istek).then(y => y || fetch(istek).then(yanit => sakla(istek, yanit)));
}

// Telefonun takvimine aktarma: dosyanın içeriği adresin içinde gelir, sunucuya
// gitmeden burada takvim dosyası olarak geri verilir.
function takvimDosyasi(url) {
  const bayt = Uint8Array.from(atob(url.searchParams.get('d') || ''), k => k.charCodeAt(0));
  return new Response(bayt, { headers: {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="hatirlatma.ics"',
  } });
}

self.addEventListener('fetch', e => {
  const istek = e.request;
  if (istek.method !== 'GET') return;
  const url = new URL(istek.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(KAPSAM)) return;
  if (url.pathname.endsWith('/hatirlatma.ics')) { e.respondWith(takvimDosyasi(url)); return; }
  if (istek.mode === 'navigate') { e.respondWith(agOnce(istek, './')); return; }
  if (/\.(webp|png)$/.test(url.pathname)) { e.respondWith(kopyaOnce(istek)); return; }
  e.respondWith(agOnce(istek));
});
