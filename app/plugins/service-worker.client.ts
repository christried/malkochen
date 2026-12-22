// Registers public/sw.js, which opens malkochen without a connection (the
// app shell, #461) or shows the Offline page. Once the page has loaded, so it
// never competes with the first render.
//
// The worker keeps the app's built files as they are fetched, and the app shell
// once it has all of those that open it. A first visit loaded its files before
// the worker took control, and a page not opened yet has its files not loaded:
// so once the worker is in control, this loads the files of the pages the shell
// opens and tells the worker everything the page has loaded; the worker
// fetches what it doesn't have yet (keepShell in public/sw.js). In the browser
// tests only if the page asks (window.e2eSeedOffline): the development server
// has hundreds of files, which would slow every test.

// The start, the share target, a Board, its Recap, a Dish.
const SHELL_PATHS = ['/', '/share', '/b/kept', '/b/kept/recap', '/b/kept/dish']

export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return
  const { app: { buildId }, public: { e2e } } = useRuntimeConfig()
  // What the browser remembers the page loaded, below. Its usual 250 can all
  // be the images of a full Board.
  performance.setResourceTimingBufferSize(2000)

  async function keepForOffline() {
    const worker = navigator.serviceWorker.controller
    if (!worker || !navigator.onLine) return
    for (const path of SHELL_PATHS) await preloadRouteComponents(path)
    if (e2e && !(window as { e2eSeedOffline?: boolean }).e2eSeedOffline) return
    const files = new Set<string>()
    const stylesheets = new Set<string>()
    for (const { name, initiatorType } of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      if (!/\/(?:_nuxt|_fonts)\//.test(name) || name.includes('/_nuxt/builds/latest.json')) continue
      if (initiatorType === 'link' && /\.css(?:\?|$)/.test(name)) stylesheets.add(name)
      else files.add(name)
    }
    worker.postMessage({ type: 'keep-shell', build: buildId, files: [...files], stylesheets: [...stylesheets] })
  }
  const register = () => navigator.serviceWorker.register('/sw.js')
    .then(keepForOffline)
    .catch((error: unknown) => {
      console.warn('[service-worker] not registered:', error)
    })
  // Again once the first worker takes control, or a new version of it, and
  // when a connection is back that wasn't there, or broke off, the first time.
  navigator.serviceWorker.addEventListener('controllerchange', () => void keepForOffline())
  window.addEventListener('online', () => void keepForOffline())
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })

  // A tapped push notification (#219) opens its Dish or Board here when the
  // app is open already; the service worker only says which.
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent<{ type?: string, url?: unknown }>) => {
    const { type, url } = event.data ?? {}
    if (type === 'open' && typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) void navigateTo(url)
  })
  // Not only once the page has loaded: a tap can come before.
  navigator.serviceWorker.startMessages()
})
