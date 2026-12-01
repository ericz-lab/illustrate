// The app's server: the page, its API and the items' pictures on the port ai-space gives it,
// loopback only. Bun only, no dependencies to install: `space app build` packs these files as they are.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import page from "./public/index.html";
import { apiRoutes, pictureFiles } from "./src/api.ts";
import { Illustrate } from "./src/runner.ts";
import { spaceClient } from "./src/space.ts";
import { Store } from "./src/store.ts";

const port = Number(process.env.PORT) || 8711;
const dataDir = process.env.SPACE_APP_DATA_DIR || join(import.meta.dir, "data");
await mkdir(join(dataDir, "items"), { recursive: true });

const store = new Store(join(dataDir, "illustrate.db"));
const api = process.env.SPACE_API_URL;
const token = process.env.SPACE_APP_TOKEN;
const space = api && token ? spaceClient(api, token, process.env.SPACE_APP || "illustrate") : null;
const app = new Illustrate(store, dataDir, space, "illustrator");
const resumed = app.resume();

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  // Bun closes a request idle for 10 s by default; the event stream can be quiet longer.
  idleTimeout: 255,
  // Without this Bun serves the page in development mode, whose hot-reload socket stays open while
  // the page is; the Space counts that as use and refuses to upgrade or stop the app.
  development: false,
  maxRequestBodySize: 4 * 1024 * 1024,
  routes: {
    "/": page,
    "/healthz": new Response("ok"),
    ...apiRoutes(app),
  },
  async fetch(req) {
    return (await pictureFiles(app, req)) ?? new Response("Not found", { status: 404 });
  },
});

console.log(`illustrate listening on http://127.0.0.1:${port}${space ? "" : " (no Space: nothing can be drawn)"}${resumed ? `, attached again to ${resumed} run(s)` : ""}`);

const shutdown = async () => {
  server.stop(true);
  store.close();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
