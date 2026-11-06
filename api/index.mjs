import { createApiHandler } from "../server/api.mjs";
import { SupabaseMeetingsStore } from "../server/supabase-store.mjs";

export function createVercelHandler(store) {
  const handle = createApiHandler(store);
  return async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (!url.pathname.startsWith("/api/meetings")) {
      const code = request.query?.mp_code ?? url.searchParams.get("mp_code");
      const action = request.query?.mp_action ?? url.searchParams.get("mp_action");
      if ((code && !/^[A-Z0-9]+$/i.test(code)) || (action && !["availability", "results", "final", "push", "limit"].includes(action))) {
        response.writeHead(404, { "content-type": "application/json" });
        return response.end('{"error":"NOT_FOUND"}');
      }
      request.url = `/api/meetings${code ? `/${code}` : ""}${action ? `/${action}` : ""}`;
    }
    return handle(request, response);
  };
}

export default async function handler(request, response) {
  try {
    const store = new SupabaseMeetingsStore({
      url: process.env.MEETPICK_SUPABASE_URL,
      publishableKey: process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY,
    });
    return await createVercelHandler(store)(request, response);
  } catch {
    if (!response.headersSent) response.writeHead(500, { "content-type": "application/json", "cache-control": "no-store" });
    response.end('{"error":"SERVER_CONFIGURATION_ERROR"}');
  }
}
