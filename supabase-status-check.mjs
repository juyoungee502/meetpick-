import { resolve } from "node:path";

process.loadEnvFile(resolve(".env.local"));
const url = process.env.MEETPICK_SUPABASE_URL;
const key = process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Supabase project URL or publishable key missing");
const response = await fetch(`${url}/rest/v1/rpc/meetpick_get_meeting`, {
  method: "POST",
  headers: { apikey: key, "content-type": "application/json" },
  body: JSON.stringify({ p_code: "NOT_A_MEETING" }),
  signal: AbortSignal.timeout(10000),
});
const data = await response.json().catch(() => ({}));
if (data.message?.includes("MEETING_NOT_FOUND")) console.log("Supabase connection: RPC installed and responding");
else {
  console.log(`Supabase connection: HTTP ${response.status}, code ${data.code || "unknown"}`);
  process.exitCode = 1;
}
