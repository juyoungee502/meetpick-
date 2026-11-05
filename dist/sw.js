self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* Use the safe default notification. */ }
  event.waitUntil(self.registration.showNotification(message.title || 'MeetPick 알림', {
    body: message.body || '모임 결과를 확인해 주세요.',
    icon: '/meetpick-hero.png',
    data: { url: message.url || '/' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(clients.openWindow(url.href));
});
