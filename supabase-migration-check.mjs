import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { calculateResults } from "./server/meetings-store.mjs";

const modulePath = process.argv[2];
if (!modulePath) throw new Error("Supply the path to @electric-sql/pglite/dist/index.js");
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
await db.exec("create role anon; create role authenticated;");
await db.exec(await readFile(new URL("./supabase/meetpick-v2.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("./supabase/participant-results.sql", import.meta.url), "utf8"));
await db.exec("set role anon;");
const input = {
  name: "테스트 모임", participantLimit: 2, year: 2026, month: 10, rangeStart: 2, rangeEnd: 8,
  hostAvailability: { 5: { periods: ["afternoon"], startTime: "15:00", endTime: "16:30" } },
};
const call = async (name, args) => {
  const query = `select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as result`;
  return (await db.query(query, args)).rows[0].result;
};
const created = await call("meetpick_create_meeting", [JSON.stringify(input)]);
assert.equal(created.meeting.name, input.name);
const code = created.meeting.code;
assert.equal((await call("meetpick_get_meeting", [code])).meeting.responseCount, 1);
const guest = await call("meetpick_submit_availability", [code, JSON.stringify({ availability: { 5: { periods: ["afternoon"], startTime: "15:30", endTime: "17:00" } } })]);
assert.equal(guest.responseCount, 2);
await assert.rejects(call("meetpick_get_availability", [code, guest.responseId, "wrong"]), /INVALID_EDIT_TOKEN/);
assert.equal((await call("meetpick_get_availability", [code, guest.responseId, guest.editToken])).availability[5].startTime, "15:30");
await assert.rejects(call("meetpick_get_results", [code, "wrong"]), /INVALID_HOST_TOKEN/);
const record = await call("meetpick_get_results", [code, created.hostToken]);
assert.deepEqual(record.responses.map((r) => r.isHost), [true, false]);
assert.equal(record.responses[1].availability[5].startTime, "15:30");
assert.deepEqual(calculateResults(record).bestSlots.map(({ startTime, endTime, count }) => ({ startTime, endTime, count })), [{ startTime: "15:30", endTime: "16:30", count: 2 }]);
await assert.rejects(db.query("select * from meetpick_private.responses"), /permission denied/);
await assert.rejects(call("meetpick_submit_availability", [code, JSON.stringify({ availability: { 5: { periods: ["evening"] } } })]), /MEETING_FULL/);
await call("meetpick_submit_availability", [code, JSON.stringify({ responseId: guest.responseId, editToken: guest.editToken, availability: { 5: { periods: ["evening"] } } })]);
assert.equal((await call("meetpick_get_availability", [code, guest.responseId, guest.editToken])).availability[5].periods[0], "evening");
await db.close();
console.log("Postgres migration: create, read, submit, update, overlap, capacity and access checks passed");
