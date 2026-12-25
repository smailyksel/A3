/* Plak: çevrimdışı çalışma ve anında açılış.
   Uygulama dosyaları kurulumda cihaza alınır ve hep oradan açılır; internet
   beklenmez. Yeni sürüm arka planda iner, hazır olunca sayfa ona geçer.
   Şarkılar burada değil, uygulamanın kendi deposunda (IndexedDB) durur.
   Dosyalarda değişiklik yapıldığında SURUM artırılmalıdır; artırılmazsa
   değişiklik kurulu uygulamalara ulaşmaz. */

const SURUM = 'plak-v4';

const DOSYALAR = [
  './',
  'index.html',
  'app.css',
  'etiket.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'fonts/urbanist-latin-wght-normal.woff2',
  'fonts/urbanist-latin-ext-wght-normal.woff2',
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
      .then(adlar => Promise.all(adlar.filter(a => a.startsWith('plak-') && a !== SURUM).map(a => caches.delete(a))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const istek = e.request;
  if (istek.method !== 'GET') return;
  const url = new URL(istek.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(KAPSAM)) return;
  e.respondWith(
    caches.open(SURUM)
      .then(c => c.match(istek.mode === 'navigate' ? './' : istek, { ignoreSearch: true }))
      .then(y => y || fetch(istek))
  );
});
