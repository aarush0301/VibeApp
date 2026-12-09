// Vibe App service worker: shows push notifications and opens the right plan when one is tapped.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', event => {
  let data
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Vibe App', body: event.data ? event.data.text() : '' }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Vibe App', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      tag: data.tag,                 // same tag replaces the older notification (used for chat)
      renotify: Boolean(data.tag),
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus()
        client.postMessage({ type: 'open-url', url })   // the app is already open: tell it where to go
        return
      }
    }
    await self.clients.openWindow(url)                  // the app is closed: open it at that address
  })())
})