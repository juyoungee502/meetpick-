import { createServer as createHttpServer } from "node:http";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { createServer as createViteServer } from "vite";
import { createApiHandler } from "./server/api.mjs";
import { MeetingsStore } from "./server/meetings-store.mjs";
import { SupabaseMeetingsStore } from "./server/supabase-store.mjs";

const port = Number(process.env.MEETPICK_PORT || 4311);
if (existsSync(resolve(".env.local"))) process.loadEnvFile(resolve(".env.local"));
const supabaseUrl = process.env.MEETPICK_SUPABASE_URL;
const supabaseKey = process.env.MEETPICK_SUPABASE_PUBLISHABLE_KEY;
const dataSource = process.env.MEETPICK_DATA_SOURCE || "local";
if (!["local", "supabase"].includes(dataSource)) throw new Error("MEETPICK_DATA_SOURCE must be local or supabase");
if (dataSource === "supabase" && (!supabaseUrl || !supabaseKey)) throw new Error("Set both MEETPICK_SUPABASE_URL and MEETPICK_SUPABASE_PUBLISHABLE_KEY");
const store = dataSource === "supabase"
  ? new SupabaseMeetingsStore({ url: supabaseUrl, publishableKey: supabaseKey })
  : new MeetingsStore({ filePath: resolve(".data/meetings.json") });
if (store.load) await store.load();
const handleApi = createApiHandler(store);
const vite = await createViteServer({
  root: resolve("dist"),
  server: { middlewareMode: true },
  appType: "spa",
});

const server = createHttpServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response);
    return;
  }
  vite.middlewares(request, response);
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`MeetPick local: http://127.0.0.1:${port}\n`);
});

async function shutdown() {
  await vite.close();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
