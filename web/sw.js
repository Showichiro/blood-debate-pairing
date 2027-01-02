// Tabula — Offline-first versioned Service Worker (stamped by build-web.ps1)
const CACHE_NAME = 'tabula-v5-__ASSET_VER__'

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css?v=__ASSET_VER__',
  './host.js?v=__ASSET_VER__',
  './window.js?v=__ASSET_VER__',
  './render.js?v=__ASSET_VER__',
  './tabula.js?v=__ASSET_VER__',
  './codec.js?v=__ASSET_VER__',
  './theme.js?v=__ASSET_VER__',
  './modals.js?v=__ASSET_VER__',
  './abi.js',
  './editor.js',
  './trap.js',
  './ui.wgsl',
  './surface.wasm?v=__ASSET_VER__',
  './favicon.svg?v=5',
  './favicon-32.png?v=5',
  './apple-touch-icon.png?v=5',
  './icon-192.png?v=5',
  './icon-512.png?v=5',
  './manifest.webmanifest?v=5',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(PRECACHE_URLS.map((u) => cache.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('tabula-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // Runtime cache Google Fonts CSS & woff2 files so Inter + IBM Plex Sans JP work offline too
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((hit) => {
          const network = fetch(req).then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache.put(req, res.clone())
            }
            return res
          }).catch(() => hit)
          return hit || network
        }),
      ),
    )
    return
  }

  if (url.origin !== self.location.origin) return

  // Network-first for HTML navigations so updates ship fast, falling back to cached index.html offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./'))),
    )
    return
  }

  // Cache-first for same-origin static assets (immutable versioned URLs + precached runtime)
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
        }
        return res
      })
    }),
  )
})
