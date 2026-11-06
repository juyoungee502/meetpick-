import { notifyHost } from './push.mjs';

function json(response, status = 200) {
  return { status, body: JSON.stringify(response), contentType: "application/json; charset=utf-8" };
}

function errorResponse(error) {
  const statusByCode = {
    MEETING_NOT_FOUND: 404,
    MEETING_EXPIRED: 410,
    MEETING_FULL: 409,
    INVALID_HOST_TOKEN: 403,
    INVALID_EDIT_TOKEN: 403,
    EMPTY_AVAILABILITY: 400,
    MEETING_FINALIZED: 409,
    RESPONSES_INCOMPLETE: 409,
    NOT_ALL_AVAILABLE: 409,
  };
  const code = error.message || "INTERNAL_ERROR";
  return json({ error: code }, statusByCode[code] || (code.startsWith("INVALID_") ? 400 : 500));
}

export async function readJson(request) {
  // Vercel Functions can expose an already-parsed body as a lazy getter.
  if (request.body !== undefined && request.body !== null) {
    const raw = typeof request.body === "string" ? request.body : JSON.stringify(request.body);
    if (Buffer.byteLength(raw, "utf8") > 256 * 1024) throw new Error("PAYLOAD_TOO_LARGE");
    try { return typeof request.body === "string" ? JSON.parse(raw) : request.body; } catch { throw new Error("INVALID_JSON"); }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error("PAYLOAD_TOO_LARGE");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new Error("INVALID_JSON"); }
}

export function createApiHandler(store) {
  return async function handleApi(request, response) {
    const url = new URL(request.url, "http://localhost");
    const method = request.method || "GET";
    try {
      let result;
      if (method === "POST" && url.pathname === "/api/meetings") {
        result = json(await store.createMeeting(await readJson(request)), 201);
      } else {
        const match = url.pathname.match(/^\/api\/meetings\/([A-Z0-9]+)(?:\/(availability|results|final|push|limit))?$/i);
        if (!match) result = json({ error: "NOT_FOUND" }, 404);
        else {
          const [, code, action] = match;
          if (method === "GET" && !action) {
            const meeting = await store.getMeeting(code);
            result = meeting ? json({ meeting }) : json({ error: "MEETING_NOT_FOUND" }, 404);
          } else if (method === "POST" && action === "availability") {
            const input = await readJson(request);
            const submitted = await store.submitAvailability(code, input);
            if (!input.responseId) {
              try {
                const meeting = await store.getMeeting(code);
                if (meeting && submitted.responseCount === meeting.participantLimit) await notifyHost(store, code);
              } catch { /* Submitting availability must succeed even if notification delivery fails. */ }
            }
            result = json(submitted, 201);
          } else if (method === "GET" && action === "availability") {
            result = json(await store.getAvailability(code, request.headers["x-meetpick-response-id"], request.headers["x-meetpick-edit-token"]));
          } else if (method === "GET" && action === "results") {
            result = json(await store.getResults(code, request.headers["x-meetpick-host-token"]));
          } else if (method === "GET" && action === "final") {
            result = json(await store.getFinal(code));
          } else if (method === "POST" && action === "final") {
            result = json(await store.finalize(code, request.headers["x-meetpick-host-token"], await readJson(request)));
          } else if (method === "POST" && action === "push" && store.registerPush) {
            result = json(await store.registerPush(code, request.headers["x-meetpick-host-token"], await readJson(request)));
          } else if (method === "POST" && action === "limit") {
            const input = await readJson(request);
            result = json(await store.updateLimit(code, request.headers["x-meetpick-host-token"], input.limit));
          } else result = json({ error: "METHOD_NOT_ALLOWED" }, 405);
        }
      }
      response.writeHead(result.status, {
        "content-type": result.contentType,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      response.end(result.body);
    } catch (error) {
      const result = errorResponse(error);
      response.writeHead(result.status, { "content-type": result.contentType, "cache-control": "no-store" });
      response.end(result.body);
    }
  };
}
