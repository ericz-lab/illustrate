/**
 * The app's HTTP surface, relative to its own origin: the JSON API under api/, the page's event
 * stream api/live, and the pictures under items/<id>/images/ (only that directory, see src/files.ts).
 */
import { AppError, errorResponse } from "./errors.ts";
import { ITEM_ID, servePicture, zipItem } from "./files.ts";
import { parseBodyModel, parseItemForm, parseMessage, parseShotNumber, parseShots } from "./form.ts";
import type { Illustrate, LiveEvent } from "./runner.ts";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

/** Writes come from the app's own page only: never from another site or an opaque origin. */
export function sameOrigin(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (origin === "null") return false;
  if (origin) {
    try {
      return new URL(origin).host === (req.headers.get("host") ?? new URL(req.url).host);
    } catch {
      return false;
    }
  }
  const site = req.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

type Handler = (req: Request & { params: Record<string, string> }) => Response | Promise<Response>;
const wrap = (fn: Handler): Handler => async (req) => {
  try {
    if (!sameOrigin(req)) throw new AppError("cross_origin", 403);
    return await fn(req);
  } catch (e) {
    return errorResponse(e);
  }
};

/** A file name for the download: the title in ASCII, else "illustrations". */
export function downloadName(title: string): string {
  const ascii = title.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase();
  return `${ascii || "illustrations"}.zip`;
}

/** The real title as a file name for `filename*=UTF-8''…`. */
export function downloadNameUtf8(title: string): string {
  const trim = (s: string) => s.replace(/^[.\-\s]+|[.\-\s]+$/g, "");
  const tidy = title.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f\u007f…]/g, "-").replace(/\s+/g, "-").replace(/-[\p{P}-]*-/gu, "-");
  const name = trim(Array.from(trim(tidy)).slice(0, 60).join(""));
  return `${name || "illustrations"}.zip`;
}

const rfc5987 = (s: string) => encodeURIComponent(s).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function liveStream(app: Illustrate, signal: AbortSignal, keepaliveMs = 20_000): Response {
  const enc = new TextEncoder();
  let off = () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const send = (s: string) => {
        try {
          ctrl.enqueue(enc.encode(s));
        } catch {
          close();
        }
      };
      const close = () => {
        off();
        if (timer) clearInterval(timer);
        try {
          ctrl.close();
        } catch {
          // already closed
        }
      };
      send(": hello\n\n");
      off = app.subscribe((e: LiveEvent) => send(`data: ${JSON.stringify(e)}\n\n`));
      timer = setInterval(() => send(": keepalive\n\n"), keepaliveMs);
      signal.addEventListener("abort", close);
    },
    cancel() {
      off();
      if (timer) clearInterval(timer);
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

/** What the conversation shows for a button's message (the page sends it in its language). */
function label(body: unknown, fallback: string): string {
  const v = body && typeof body === "object" ? (body as { label?: unknown }).label : undefined;
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 200) : "";
  return s || fallback;
}

const readJson = async (req: Request): Promise<unknown> => req.json().catch(() => null);

export function apiRoutes(app: Illustrate) {
  return {
    "/api/items": {
      GET: wrap(() => json({ ok: true, items: app.store.items() })),
      POST: wrap(async (req) => {
        let fd: FormData;
        try {
          fd = await req.formData();
        } catch {
          throw new AppError("bad_request");
        }
        const { item, message } = await app.create(await parseItemForm(fd));
        return json({ ok: true, item, message }, 202);
      }),
    },
    "/api/items/:id": {
      GET: wrap(async (req) => {
        const item = await app.view(req.params.id!);
        return json({ ok: true, item, messages: app.store.messages(item.id) });
      }),
      DELETE: wrap(async (req) => {
        await app.remove(req.params.id!);
        return json({ ok: true });
      }),
    },
    "/api/models": {
      GET: wrap(async () => json({ ok: true, ...(await app.models()) })),
    },
    "/api/items/:id/messages": {
      POST: wrap(async (req) => {
        app.must(req.params.id!);
        const body = await readJson(req);
        const message = await app.send(req.params.id!, parseMessage(body), parseBodyModel(body));
        return json({ ok: true, message }, 202);
      }),
    },
    "/api/items/:id/draw": {
      POST: wrap(async (req) => {
        app.must(req.params.id!);
        const body = await readJson(req);
        const shots = parseShots(body);
        const message = await app.draw(req.params.id!, shots, label(body, `Draw ${shots.join(", ")}`), parseBodyModel(body));
        return json({ ok: true, message }, 202);
      }),
    },
    "/api/items/:id/shots/:n/redraw": {
      POST: wrap(async (req) => {
        app.must(req.params.id!);
        const n = parseShotNumber(req.params.n);
        const body = await readJson(req);
        const message = await app.redraw(req.params.id!, n, false, label(body, `Redraw picture ${n}`), parseBodyModel(body));
        return json({ ok: true, message }, 202);
      }),
    },
    "/api/items/:id/shots/:n/retry": {
      POST: wrap(async (req) => {
        app.must(req.params.id!);
        const n = parseShotNumber(req.params.n);
        const body = await readJson(req);
        const message = await app.redraw(req.params.id!, n, true, label(body, `Retry picture ${n}`), parseBodyModel(body));
        return json({ ok: true, message }, 202);
      }),
    },
    "/api/items/:id/shots/:n/restore": {
      POST: wrap(async (req) => {
        app.must(req.params.id!);
        const n = parseShotNumber(req.params.n);
        const body = await readJson(req);
        const k = Number(body && typeof body === "object" ? (body as { version?: unknown }).version : NaN);
        if (!Number.isInteger(k) || k < 1) throw new AppError("version_unknown", 404);
        return json({ ok: true, item: await app.restore(req.params.id!, n, k) });
      }),
    },
    "/api/items/:id/stop": {
      POST: wrap(async (req) => json({ ok: true, stopped: await app.stop(req.params.id!) })),
    },
    "/api/items/:id/download": {
      GET: wrap(async (req) => {
        const item = app.must(req.params.id!);
        const plan = await app.plan(item.id);
        if (!plan) throw new AppError("no_plan", 404);
        const data = await zipItem(app.dir(item.id), plan);
        if (!data) throw new AppError("no_pictures", 404);
        return new Response(data, {
          headers: {
            "content-type": "application/zip",
            "content-disposition": `attachment; filename="${downloadName(item.title)}"; filename*=UTF-8''${rfc5987(downloadNameUtf8(item.title))}`,
            "cache-control": "no-store",
          },
        });
      }),
    },
    "/api/live": { GET: (req: Request) => liveStream(app, req.signal) },
  };
}

const PICTURE_PATH = /^\/items\/([^/]+)\/images\/(.+)$/;

/** items/<id>/images/<path>: the item's pictures and their earlier versions, nothing else. */
export async function pictureFiles(app: Illustrate, req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const m = PICTURE_PATH.exec(url.pathname);
  if (!m) return null;
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const id = m[1]!;
  if (!ITEM_ID.test(id) || !app.store.item(id)) return new Response("Not found", { status: 404 });
  return servePicture(app.dir(id), m[2]!, req.method);
}
