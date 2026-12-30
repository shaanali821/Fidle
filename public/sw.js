const settingsCache = 'fidle-push-settings-v1';
const accountKey = new URL('__push-account',self.registration.scope).href;

self.addEventListener('install',() => self.skipWaiting());
self.addEventListener('activate',event => event.waitUntil(self.clients.claim()));
self.addEventListener('message',event => {
  if (event.data?.type !== 'fidle-account' || !event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  const userId = typeof event.data.userId === 'string' ? event.data.userId : null;
  event.waitUntil((async () => {
    const cache = await caches.open(settingsCache);
    await cache.put(accountKey,new Response(JSON.stringify({userId})));
    if (!userId) {
      const notifications = await self.registration.getNotifications();
      notifications.forEach(notification => notification.close());
      await self.navigator.clearAppBadge?.();
    }
  })());
});

self.addEventListener('push',event => {
  event.waitUntil((async () => {
    let message;
    try { message = event.data.json(); } catch { return; }
    const cache = await caches.open(settingsCache);
    const saved = await cache.match(accountKey);
    const account = saved && await saved.json();
    // Do not show a former account's messages on a shared or signed-out browser.
    if (!account?.userId || account.userId !== message.userId) return;
    const url = new URL(message.url || '#messages',self.registration.scope);
    if (url.origin !== self.location.origin) return;
    await self.registration.showNotification(message.title || 'New message on Fidle',{
      body:message.body || 'Open Fidle to read your message.',tag:message.tag || 'fidle-message',
      icon:new URL('icon.svg',self.registration.scope).href,
      data:{url:url.href,userId:message.userId},renotify:true
    });
    try { await self.navigator.setAppBadge?.(); } catch {}
  })());
});

self.addEventListener('notificationclick',event => {
  event.notification.close();
  event.waitUntil((async () => {
    const cache = await caches.open(settingsCache);
    const saved = await cache.match(accountKey);
    const account = saved && await saved.json();
    if (account?.userId !== event.notification.data?.userId) return;
    const url = new URL(event.notification.data?.url || '#messages',self.registration.scope);
    if (url.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope) && 'navigate' in client) {
        await client.navigate(url.href);
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});
