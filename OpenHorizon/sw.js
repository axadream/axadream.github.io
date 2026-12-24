// Replaces the service worker of the app that used to live here (OpenHorizon, now Feedalcove).
// Browsers that used the old app still open their saved copy of it. They check this file for
// updates, find this version, and it moves them to the new address and then removes itself.
// It deletes only the old copy of the app's files. Feeds, articles and settings are kept.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    for (const name of await caches.keys()) if (name.endsWith(scope)) await caches.delete(name);
    const open = (await self.clients.matchAll({ type: 'window' })).filter((c) => c.url.startsWith(scope));
    await Promise.all(open.map((c) => {
      const { search, hash } = new URL(c.url);
      return c.navigate('/Feedalcove/' + search + hash).catch(() => {});
    }));
    await self.registration.unregister();
  })());
});
