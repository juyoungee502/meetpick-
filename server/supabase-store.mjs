import { calculateResults } from "./meetings-store.mjs";

// Only a publishable key is accepted. Database access is limited to the
// explicit RPCs in supabase/meetpick-v2.sql; no table credentials are sent.
export class SupabaseMeetingsStore {
  constructor({ url, publishableKey, fetchImpl = globalThis.fetch }) {
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url || "")) throw new Error("INVALID_SUPABASE_URL");
    if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey || "")) throw new Error("INVALID_SUPABASE_PUBLISHABLE_KEY");
    this.url = url;
    this.publishableKey = publishableKey;
    this.fetch = fetchImpl;
  }

  async rpc(name, payload) {
    const response = await this.fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: this.publishableKey, "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const known = /\b(?:INVALID_NAME|INVALID_DISPLAY_NAME|INVALID_PARTICIPANT_LIMIT|INVALID_MONTH|INVALID_RANGE|INVALID_AVAILABILITY|INVALID_FINAL_TIME|EMPTY_AVAILABILITY|MEETING_NOT_FOUND|MEETING_EXPIRED|MEETING_FULL|MEETING_FINALIZED|RESPONSES_INCOMPLETE|NOT_ALL_AVAILABLE|INVALID_HOST_TOKEN|INVALID_EDIT_TOKEN)\b/.exec(data.message || "");
      throw new Error(known?.[0] || "SUPABASE_UNAVAILABLE");
    }
    return data;
  }

  createMeeting(input) { return this.rpc("meetpick_create_meeting", { p_input: input }); }
  async getMeeting(code) { return (await this.rpc("meetpick_get_meeting", { p_code: code })).meeting; }
  getAvailability(code, responseId, editToken) { return this.rpc("meetpick_get_availability", { p_code: code, p_response_id: responseId, p_edit_token: editToken }); }
  submitAvailability(code, input) { return this.rpc("meetpick_submit_availability", { p_code: code, p_input: input }); }
  getFinal(code) { return this.rpc("meetpick_get_final", { p_code: code }); }
  updateLimit(code, token, limit) { return this.rpc("meetpick_update_limit", { p_code: code, p_host_token: token, p_limit: limit }); }
  registerPush(code, token, subscription) { return this.rpc("meetpick_register_push", { p_code: code, p_host_token: token, p_subscription: subscription }); }
  getPushSubscriptions(code, secret) { return this.rpc("meetpick_get_push_subscriptions", { p_code: code, p_secret: secret }); }
  finalize(code, token, input) { return this.rpc("meetpick_finalize", { p_code: code, p_host_token: token, p_day: input.day, p_start: input.startTime, p_end: input.endTime }); }
  async getResults(code, hostToken) {
    const record = await this.rpc("meetpick_get_results", { p_code: code, p_host_token: hostToken });
    return calculateResults(record);
  }
}
