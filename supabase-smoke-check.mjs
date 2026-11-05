import assert from "node:assert/strict";
import { resolve } from "node:path";
import { SupabaseMeetingsStore } from "./server/supabase-store.mjs";

if (!process.argv.includes("--create-test-meeting")) throw new Error("Use --create-test-meeting to create one clearly labelled test record");
process.loadEnvFile(resolve(".env.local"));
const store = new SupabaseMeetingsStore({ url: process.env.MEETPICK_SUPABASE_URL, publishableKey: process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY });
const created = await store.createMeeting({
  name: "연결 점검용", participantLimit: 2, year: 2026, month: 10, rangeStart: 5, rangeEnd: 6,
  hostAvailability: { 5: { periods: ["afternoon"], startTime: "15:00", endTime: "16:30" } },
});
const code = created.meeting.code;
assert.equal((await store.getMeeting(code)).name, "연결 점검용");
const guest = await store.submitAvailability(code, { availability: { 5: { periods: ["afternoon"], startTime: "15:30", endTime: "17:00" } } });
assert.equal((await store.getAvailability(code, guest.responseId, guest.editToken)).availability[5].startTime, "15:30");
const result = await store.getResults(code, created.hostToken);
assert.deepEqual(result.bestSlots.map(({ startTime, endTime, count }) => ({ startTime, endTime, count })), [{ startTime: "15:30", endTime: "16:30", count: 2 }]);
console.log(`Supabase smoke test passed; one test meeting created: ${code}`);
