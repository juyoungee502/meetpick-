(function initMeetPickApi(root) {
  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "content-type": "application/json", ...(options.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP_${response.status}`);
    return data;
  }

  root.MeetPickApi = {
    createMeeting(payload) {
      return request("/api/meetings", { method: "POST", body: JSON.stringify(payload) });
    },
    getMeeting(code) {
      return request(`/api/meetings/${encodeURIComponent(code)}`);
    },
    submitAvailability(code, payload) {
      return request(`/api/meetings/${encodeURIComponent(code)}/availability`, { method: "POST", body: JSON.stringify(payload) });
    },
    getAvailability(code, responseId, editToken) {
      return request(`/api/meetings/${encodeURIComponent(code)}/availability`, { headers: { "x-meetpick-response-id": responseId, "x-meetpick-edit-token": editToken } });
    },
    getResults(code, hostToken) {
      return request(`/api/meetings/${encodeURIComponent(code)}/results`, { headers: { "x-meetpick-host-token": hostToken } });
    },
    getFinal(code) { return request(`/api/meetings/${encodeURIComponent(code)}/final`); },
    updateLimit(code, token, limit) { return request(`/api/meetings/${encodeURIComponent(code)}/limit`, { method: "POST", headers: { "x-meetpick-host-token": token }, body: JSON.stringify({limit}) }); },
    finalize(code, token, payload) { return request(`/api/meetings/${encodeURIComponent(code)}/final`, { method: "POST", headers: { "x-meetpick-host-token": token }, body: JSON.stringify(payload) }); },
    registerPush(code, token, subscription) { return request(`/api/meetings/${encodeURIComponent(code)}/push`, { method: "POST", headers: { "x-meetpick-host-token": token }, body: JSON.stringify(subscription) }); },
  };
}(globalThis));
