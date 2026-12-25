// Lets the game open quickly, and without a network at all for a match against the bots.
// Whatever is not one of its own files goes straight to the network: PeerJS, other hosts, and anything but GET.

// Every build registers this file under another query, so old files go away together with the version that they belong to.
const CACHE = `co-ty-phu${self.location.search}`

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request('./', { cache: 'reload' }))))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  const clean = async () => {
    for (const name of await caches.keys()) if (name.startsWith('co-ty-phu') && name !== CACHE) await caches.delete(name)
    await self.clients.claim()
  }
  event.waitUntil(clean())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  // Music is asked for in pieces, which a cache cannot keep.
  if (request.method !== 'GET' || origin !== self.location.origin || request.headers.has('range')) return
  if (request.mode === 'navigate') event.respondWith(openPage(request))
  // Their names change along with what is in them.
  else if (pathname.includes('/assets/')) event.respondWith(keepFirst(request))
  else event.respondWith(askFirst(request))
})

/** A page that is asked for instead of a missing file must not be kept in its place. */
async function askNetwork(request) {
  const response = await fetch(request)
  if (response.status === 200 && !response.headers.get('content-type')?.includes('text/html')) {
    const cache = await caches.open(CACHE)
    // A full disk is no reason to go without the file.
    await cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

// The same file is asked for with and without an Origin, and some servers say that this makes a difference.
const kept = (request) => caches.match(request, { ignoreVary: true })

const keepFirst = async (request) => (await kept(request)) ?? askNetwork(request)

const askFirst = (request) => askNetwork(request).catch(async (error) => (await kept(request)) ?? Promise.reject(error))

/**
 * Always the newest version, past every other cache on the way. The one that has been kept is only for when there is no
 * network. The invite code is left to the page itself.
 */
const openPage = (request) => fetch(request, { cache: 'no-store' }).catch(async (error) => (await caches.match('./')) ?? Promise.reject(error))
