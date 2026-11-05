// Read-only probe; never prints credentials.
process.loadEnvFile('.env.local');
process.loadEnvFile('.env.push');
for (const [name, body] of [
  ['meetpick_get_final', { p_code: 'NOEXIST' }],
  ['meetpick_get_push_subscriptions', { p_code: 'NOEXIST', p_secret: process.env.MEETPICK_PUSH_SECRET }],
]) {
  const response = await fetch(`${process.env.MEETPICK_SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  console.log(name, response.status, result.code || 'OK');
}
