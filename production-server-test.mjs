import test from "node:test";
import assert from "node:assert/strict";
import { createProductionServer } from "./production-server.mjs";
import { MeetingsStore } from "./server/meetings-store.mjs";

test("production server serves the app and API without exposing local files", async () => {
  const server = createProductionServer(new MeetingsStore());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /모임의 즐거움/);
    assert.equal((await fetch(`${origin}/join/ABC123`)).status, 200);
    assert.equal((await fetch(`${origin}/app.js`)).status, 200);
    assert.equal((await fetch(`${origin}/.env.local`)).status, 404);
    const created = await fetch(`${origin}/api/meetings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "서버 테스트", participantLimit: 2, year: 2026, month: 10, rangeStart: 2, rangeEnd: 5,
        hostAvailability: { 3: { periods: ["evening"] } } }),
    });
    assert.equal(created.status, 201);
    const data = await created.json();
    assert.equal((await fetch(`${origin}/api/meetings/${data.meeting.code}`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
