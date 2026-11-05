import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApiHandler } from "./server/api.mjs";
import { SupabaseMeetingsStore } from "./server/supabase-store.mjs";

const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/availability-parser.js", ["availability-parser.js", "text/javascript; charset=utf-8"]],
  ["/meeting-api.js", ["meeting-api.js", "text/javascript; charset=utf-8"]],
  ["/push-config.js", ["push-config.js", "text/javascript; charset=utf-8"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
  ["/meetpick-hero.png", ["meetpick-hero.png", "image/png"]],
]);

export function createProductionServer(store) {
  const handleApi = createApiHandler(store);
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) return await handleApi(request, response);
      if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405, { allow: "GET, HEAD" });
        return response.end();
      }
      const path = /^\/join\/[A-Z0-9]+\/?$/i.test(url.pathname) ? "/" : url.pathname;
      const asset = assets.get(path);
      if (!asset) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" });
        return response.end("Not found");
      }
      const body = await readFile(fileURLToPath(new URL(`./dist/${asset[0]}`, import.meta.url)));
      response.writeHead(200, { "content-type": asset[1], "cache-control": "no-cache", "x-content-type-options": "nosniff" });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      if (!response.headersSent) response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("Internal server error");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.MEETPICK_SUPABASE_URL;
  const publishableKey = process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) throw new Error("Set MEETPICK_SUPABASE_URL and MEETPICK_SUPABASE_PUBLISHABLE_KEY before starting");
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const server = createProductionServer(new SupabaseMeetingsStore({ url, publishableKey }));
  server.listen(port, process.env.HOST || "0.0.0.0", () => console.log(`MeetPick server listening on port ${port}`));
}
