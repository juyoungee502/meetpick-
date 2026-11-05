import webpush from 'web-push';

export async function notifyHost(store, code) {
  const secret = process.env.MEETPICK_PUSH_SECRET?.trim();
  const privateKey = process.env.MEETPICK_VAPID_PRIVATE_KEY?.trim();
  const publicKey = process.env.MEETPICK_VAPID_PUBLIC_KEY?.trim();
  if (!secret || !privateKey || !publicKey || !store.getPushSubscriptions) return;
  const subscriptions = await store.getPushSubscriptions(code, secret);
  const vapidDetails = { subject: 'mailto:rjy6884@gmail.com', publicKey, privateKey };
  const payload = JSON.stringify({ title: '친구들이 모두 응답했어요!', body: 'MeetPick에서 만날 시간을 확정해 주세요.', url: `/?host=${encodeURIComponent(code)}` });
  await Promise.allSettled(subscriptions.map((subscription) => webpush.sendNotification(subscription, payload, { vapidDetails, TTL: 86400 })));
}
