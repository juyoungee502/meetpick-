import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createVercelHandler } from "./api/index.mjs";
import { MeetingsStore } from "./server/meetings-store.mjs";

test("Vercel rewrites route requests and accept already-parsed JSON", async () => {
  const store = new MeetingsStore();
  const handler = createVercelHandler(store);
  const payload = { name: "Vercel 테스트", participantLimit: 2, year: 2026, month: 10, rangeStart: 2, rangeEnd: 5,
    hostAvailability: { 3: { periods: ["evening"], startTime: "20:00", endTime: "22:00" } } };
  const server = createServer((req, res) => {
    if (req.method === "POST") req.body = payload;
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const create = await fetch(`${origin}/api/index`, { method: "POST" });
    assert.equal(create.status, 201);
    const { meeting, hostToken } = await create.json();
    const read = await fetch(`${origin}/api/index?mp_code=${meeting.code}`);
    assert.equal((await read.json()).meeting.name, payload.name);
    const result = await fetch(`${origin}/api/index?mp_code=${meeting.code}&mp_action=results`, { headers: { "x-meetpick-host-token": hostToken } });
    assert.equal(result.status, 200);
    const invalid = await fetch(`${origin}/api/index?mp_code=INVALID&mp_action=unexpected`);
    assert.equal(invalid.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
