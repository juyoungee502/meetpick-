import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createApiHandler } from "./server/api.mjs";
import { MeetingsStore, calculateResults } from "./server/meetings-store.mjs";
import { SupabaseMeetingsStore } from "./server/supabase-store.mjs";

const meetingInput = {
  name: "유주영친구들모임",
  participantLimit: 4,
  year: 2026,
  month: 10,
  rangeStart: 2,
  rangeEnd: 8,
  hostAvailability: {
    5: { periods: ["evening"], startTime: "21:00" },
    6: { periods: ["evening"], startTime: "21:00" },
  },
};

test("equal counts with different participants remain separate and detailed responses stay host-only", async () => {
  const store = new MeetingsStore();
  const created = await store.createMeeting({ ...meetingInput, hostAvailability: {5:{periods:['afternoon'],startTime:'12:00',endTime:'14:00'}} });
  await store.submitAvailability(created.meeting.code, {availability:{5:{periods:['afternoon'],startTime:'12:00',endTime:'13:00'}}});
  await store.submitAvailability(created.meeting.code, {availability:{5:{periods:['afternoon'],startTime:'13:00',endTime:'14:00'}}});
  const result = store.getResults(created.meeting.code, created.hostToken);
  assert.deepEqual(result.participants.map((p) => p.label), ['주최자','참여자 1','참여자 2']);
  assert.deepEqual(result.bestSlots.map((s) => [s.startTime,s.endTime,s.participantIndexes]), [['12:00','13:00',[0,1]],['13:00','14:00',[0,2]]]);
  assert.throws(() => store.getResults(created.meeting.code, 'wrong'), /INVALID_HOST_TOKEN/);
  assert.equal(JSON.stringify(result).includes('editToken'), false);
});

test("meeting store creates, updates and aggregates schedules", async () => {
  const store = new MeetingsStore();
  const created = await store.createMeeting(meetingInput);
  assert.match(created.meeting.code, /^[A-Z2-9]{7}$/);
  assert.equal(store.getMeeting(created.meeting.code).responseCount, 1);

  const guest = await store.submitAvailability(created.meeting.code, {
    availability: {
      5: { periods: ["evening"], startTime: "22:00" },
      7: { periods: ["morning"], startTime: "09:00" },
    },
  });
  assert.equal(guest.responseCount, 2);

  await store.submitAvailability(created.meeting.code, {
    responseId: guest.responseId,
    editToken: guest.editToken,
    availability: {
      5: { periods: ["evening"], startTime: "21:00" },
      6: { periods: ["evening"], startTime: "21:00" },
    },
  });

  const results = store.getResults(created.meeting.code, created.hostToken);
  assert.deepEqual(results.bestSlots.slice(0, 2).map(({ day, period, count }) => ({ day, period, count })), [
    { day: 5, period: "evening", count: 2 },
    { day: 6, period: "evening", count: 2 },
  ]);
  assert.throws(() => store.getResults(created.meeting.code, "wrong-token"), /INVALID_HOST_TOKEN/);
});

test("exact starts limit overlap and existing responses require their edit token", async () => {
  const store = new MeetingsStore();
  const created = await store.createMeeting(meetingInput);
  const guest = await store.submitAvailability(created.meeting.code, {
    availability: { 5: { periods: ["evening"], startTime: "22:00" } },
  });
  const result = store.getResults(created.meeting.code, created.hostToken);
  assert.deepEqual(result.bestSlots.map(({ day, startTime, endTime, count }) => ({ day, startTime, endTime, count })), [
    { day: 5, startTime: "22:00", endTime: "24:00", count: 2 },
  ]);
  assert.equal(store.getAvailability(created.meeting.code, guest.responseId, guest.editToken).availability[5].startTime, "22:00");
  assert.throws(() => store.getAvailability(created.meeting.code, guest.responseId, "wrong"), /INVALID_EDIT_TOKEN/);
  await assert.rejects(store.createMeeting({ ...meetingInput, month: 1, rangeEnd: 30 }), /INVALID_RANGE/);
});

test("bounded half-hour intervals survive storage and limit the overlap", async () => {
  const store = new MeetingsStore();
  const created = await store.createMeeting({ ...meetingInput, hostAvailability: { 5: { periods: ["afternoon"], startTime: "15:00", endTime: "16:30" } } });
  const guest = await store.submitAvailability(created.meeting.code, { availability: { 5: { periods: ["afternoon"], startTime: "15:30", endTime: "17:00" } } });
  assert.equal(store.getAvailability(created.meeting.code, guest.responseId, guest.editToken).availability[5].endTime, "17:00");
  const result = store.getResults(created.meeting.code, created.hostToken);
  assert.deepEqual(result.bestSlots.map(({ day, startTime, endTime, count }) => ({ day, startTime, endTime, count })), [
    { day: 5, startTime: "15:30", endTime: "16:30", count: 2 },
  ]);
});

test("HTTP API exposes create, join and availability endpoints", async () => {
  const store = new MeetingsStore();
  let server;
  let origin;
  // Some OS-assigned ephemeral ports are blocked by the Fetch standard.
  for (let attempt = 0; attempt < 5; attempt++) {
    server = createServer(createApiHandler(store));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    try { await fetch(origin); break; } catch (error) {
      await new Promise((resolve) => server.close(resolve));
      if (error.cause?.message !== "bad port" || attempt === 4) throw error;
    }
  }
  try {
    const createResponse = await fetch(`${origin}/api/meetings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(meetingInput),
    });
    assert.equal(createResponse.status, 201);
    const created = await createResponse.json();

    const meetingResponse = await fetch(`${origin}/api/meetings/${created.meeting.code}`);
    assert.equal(meetingResponse.status, 200);
    const meeting = await meetingResponse.json();
    assert.equal(meeting.meeting.name, "유주영친구들모임");

    const submitResponse = await fetch(`${origin}/api/meetings/${created.meeting.code}/availability`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ availability: { 5: { periods: ["evening"], startTime: "21:00" } } }),
    });
    assert.equal(submitResponse.status, 201);

    const forbidden = await fetch(`${origin}/api/meetings/${created.meeting.code}/results`);
    assert.equal(forbidden.status, 403);
    const resultResponse = await fetch(`${origin}/api/meetings/${created.meeting.code}/results`, {
      headers: { "x-meetpick-host-token": created.hostToken },
    });
    assert.equal(resultResponse.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Supabase adapter uses only the publishable key and calls protected RPCs", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ meeting: { code: "A123456789012345", name: "테스트" } }) };
  };
  const store = new SupabaseMeetingsStore({ url: "https://example.supabase.co", publishableKey: "sb_publishable_test", fetchImpl: fakeFetch });
  const created = await store.createMeeting(meetingInput);
  assert.equal(created.meeting.name, "테스트");
  assert.equal(calls[0].url, "https://example.supabase.co/rest/v1/rpc/meetpick_create_meeting");
  assert.equal(calls[0].options.headers.apikey, "sb_publishable_test");
  assert.deepEqual(JSON.parse(calls[0].options.body), { p_input: meetingInput });
  assert.throws(() => new SupabaseMeetingsStore({ url: "https://example.supabase.co", publishableKey: "sb_secret_test" }), /INVALID_SUPABASE_PUBLISHABLE_KEY/);
});
