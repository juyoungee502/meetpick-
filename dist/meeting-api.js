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
  };
}(globalThis));
