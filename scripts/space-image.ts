#!/usr/bin/env bun
/**
 * The only way a picture is made in this app: ai-space's POST /api/model/image, with this app's
 * token (SPACE_API_URL and SPACE_APP_TOKEN are in the agent's environment). No model is named; the
 * Space picks the picture model for the app and the tag "illustration". There is no size or aspect
 * parameter: the 16:9 landscape requirement is in the prompt text.
 *
 *   bun scripts/space-image.ts --prompt-file <item>/prompts/03.txt --out <item>/images/03-ladder.png [--ref <png>]…
 *
 * --ref sends an existing picture to edit or work from (up to 4; png, jpeg or webp): for "change
 * this picture", the current picture is the reference.
 * --out must be <item dir>/images/NN-<slug>.png. When the Space answers with another type, the
 * extension follows it. Before the new picture is written, every current picture of shot NN
 * (images/NN-*) moves to images/history/NN-<k>.<ext>: a redraw never destroys the old picture.
 *
 * Prints one JSON line and exits 0 on success, 1 on failure:
 *   {"ok":true,"file":"<absolute path>","width":1536,"height":864,"type":"image/png","seconds":71,"archived":["…/history/03-1.png"]}
 *   {"ok":false,"error":"<what failed, as the Space said it>"}
 */
import { mkdir } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { archiveCurrent, imageSize } from "../src/files.ts";

const args = process.argv.slice(2);
const values = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] !== undefined ? [args[i + 1]!] : []));
const promptFile = values("--prompt-file")[0];
const out = values("--out")[0];
const refs = values("--ref");

const fail = (why: string): never => {
  console.log(JSON.stringify({ ok: false, error: why }));
  process.exit(1);
};

if (!promptFile || !out) fail("usage: bun scripts/space-image.ts --prompt-file <file> --out <item dir>/images/NN-<slug>.png [--ref <picture>]");
const target = resolve(out!);
const name = basename(target);
const nm = /^(\d{2})-[A-Za-z0-9_-]{1,60}\.(png|jpe?g|webp)$/i.exec(name);
if (!nm || basename(dirname(target)) !== "images") fail(`--out must be <item dir>/images/NN-<slug>.png (ASCII slug), not ${out}`);
if (refs.length > 4) fail("at most 4 --ref pictures");
const pf = Bun.file(promptFile!);
if (!(await pf.exists())) fail(`no such prompt file: ${promptFile}`);
const prompt = (await pf.text()).trim();
if (!prompt) fail(`the prompt file is empty: ${promptFile}`);
if (prompt.length > 32_000) fail("the prompt is longer than 32,000 characters");
const api = process.env.SPACE_API_URL;
const token = process.env.SPACE_APP_TOKEN;
if (!api || !token) fail("SPACE_API_URL and SPACE_APP_TOKEN are not set: this runs only inside an ai-space agent turn");

const images: { data: string }[] = [];
for (const p of refs) {
  const f = Bun.file(p);
  if (!(await f.exists())) fail(`no such picture: ${p}`);
  if (f.size > 8 * 1024 * 1024) fail(`${p} is larger than 8 MB`);
  images.push({ data: Buffer.from(await f.arrayBuffer()).toString("base64") });
}

const started = Date.now();
let res: Response;
try {
  res = await fetch(new URL("/api/model/image", api), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ prompt, tag: "illustration", ...(images.length ? { images } : {}) }),
    // A picture can take minutes; Bun's fetch would drop the quiet connection after five.
    timeout: false,
  } as RequestInit);
} catch (e) {
  fail(`the Space is not answering: ${(e as Error).message}`);
}
const body = (await res!.json().catch(() => null)) as { ok?: boolean; error?: string; images?: { type?: string; data?: string }[] } | null;
if (!res!.ok || !body?.ok) {
  const why = body?.error ?? `HTTP ${res!.status}`;
  // 400: the Space has no model that can draw for this app; the owner sets one in its Settings.
  fail(res!.status === 400 ? `no picture model: this Space has no model that can draw for this app (set one in Settings → Models for the tag "illustration", or Settings → Gateway → Pictures). The Space said: ${why}` : `the picture model failed (HTTP ${res!.status}): ${why}`);
}
const first = body!.images?.find((i) => typeof i.data === "string" && i.data.length > 0);
if (!first) fail("the Space answered without a picture");
const EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" };
const want = EXT[first!.type ?? ""];
let file = target;
if (want && !(want === ".jpg" ? /\.jpe?g$/i : new RegExp(`\\${want}$`, "i")).test(file)) file = file.replace(/\.[a-z]+$/i, want);
const bytes = Buffer.from(first!.data!, "base64");
const size = imageSize(bytes);
const itemDir = dirname(dirname(file));
await mkdir(dirname(file), { recursive: true });
const archived = await archiveCurrent(itemDir, Number(nm![1]));
await Bun.write(file, bytes);
console.log(JSON.stringify({ ok: true, file, width: size?.w ?? null, height: size?.h ?? null, type: first!.type ?? null, seconds: Math.round((Date.now() - started) / 1000), archived }));
