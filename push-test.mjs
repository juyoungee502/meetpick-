import test from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import { notifyHost } from './server/push.mjs';

test('host notification uses private configuration and links to the correct meeting', async () => {
  const original = webpush.sendNotification;
  const saved = { ...process.env };
  const calls = [];
  try {
    process.env.MEETPICK_PUSH_SECRET = 'test-secret\n';
    process.env.MEETPICK_VAPID_PUBLIC_KEY = 'test-public\n';
    process.env.MEETPICK_VAPID_PRIVATE_KEY = 'test-private\n';
    webpush.sendNotification = async (...args) => { calls.push(args); };
    const subscription = { endpoint:'https://fcm.googleapis.com/fcm/send/test', keys:{} };
    await notifyHost({ getPushSubscriptions: async (code, secret) => {
      assert.equal(code, 'TEST123'); assert.equal(secret, 'test-secret'); return [subscription];
    } }, 'TEST123');
    assert.equal(calls.length, 1);
    assert.equal(JSON.parse(calls[0][1]).url, '/?host=TEST123');
    assert.equal(calls[0][2].vapidDetails.privateKey, 'test-private');
  } finally {
    webpush.sendNotification = original;
    for (const name of ['MEETPICK_PUSH_SECRET','MEETPICK_VAPID_PUBLIC_KEY','MEETPICK_VAPID_PRIVATE_KEY']) {
      if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
    }
  }
});
