/**
 * An item's files on disk, `items/<id>/` under the data directory:
 *
 *   article.md               the article, written by the server from the form
 *   plan.json                the shot list, written by the agent ({ shots: [...] }, validated here)
 *   prompts/NN.txt           the prompt for picture NN, written by the agent
 *   images/NN-<slug>.png     the current picture of shot NN
 *   images/history/NN-<k>.*  every earlier version of shot NN (k = 1, 2, …); nothing is ever overwritten
 *
 * Here: reading and checking the plan, the pictures with their real width and height (read from
 * the file's header), moving a picture into history, restoring one, serving them (path traversal
 * refused), and the zip of the current pictures.
 */
import { lstat, mkdir, readdir, realpath, rename, stat } from "node:fs/promises";
import { basename, extname, join, resolve, sep } from "node:path";

export const ITEM_ID = /^[a-z0-9]{12}$/;
/** A shot's picture as plan.json names it: images/NN-<slug>.<ext>, slug in ASCII. */
export const FILE_RE = /^images\/(\d{2})-[A-Za-z0-9_-]{1,60}\.(png|jpe?g|webp)$/;
/** A current picture in images/: NN-<slug>.<ext>. */
const CURRENT_RE = /^(\d{2})-[A-Za-z0-9_-]{1,60}\.(png|jpe?g|webp)$/i;
/** An earlier version in images/history/: NN-<k>.<ext>. */
const HISTORY_RE = /^(\d{2})-(\d{1,4})\.(png|jpe?g|webp)$/i;
export const MAX_SHOTS = 12;

export type ShotStatus = "planned" | "drawn" | "failed";
export type Shot = {
  n: number;
  after: string;
  topic: string;
  meaning: string;
  structure: string;
  xiaohei: string;
  labels: string[];
  file: string;
  status: ShotStatus;
  error?: string;
};
export type Plan = { shots: Shot[] };

export const nn = (n: number) => String(n).padStart(2, "0");

/** plan.json as the agent wrote it, checked. Throws a short English reason when it is not usable. */
export function checkPlan(raw: unknown): Plan {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { shots?: unknown }).shots)) throw new Error("plan.json has no shots list");
  const list = (raw as { shots: unknown[] }).shots;
  if (list.length > MAX_SHOTS) throw new Error(`plan.json has ${list.length} shots, at most ${MAX_SHOTS}`);
  const seen = new Set<number>();
  const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const shots = list.map((s, i): Shot => {
    if (!s || typeof s !== "object") throw new Error(`shot ${i + 1} is not an object`);
    const o = s as Record<string, unknown>;
    const n = Number(o.n);
    if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`shot ${i + 1} has no number n (1 to 99)`);
    if (seen.has(n)) throw new Error(`shot number ${n} appears twice`);
    seen.add(n);
    const topic = str(o.topic, 200);
    if (!topic) throw new Error(`shot ${n} has no topic`);
    let file = str(o.file, 200);
    const m = FILE_RE.exec(file);
    if (!m || Number(m[1]) !== n) {
      if (file) throw new Error(`shot ${n}: file must be images/${nn(n)}-<slug>.png, not ${file}`);
      file = `images/${nn(n)}-picture.png`;
    }
    const status: ShotStatus = o.status === "drawn" || o.status === "failed" ? o.status : "planned";
    const labels = Array.isArray(o.labels) ? o.labels.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 40)).slice(0, 12) : [];
    const error = str(o.error, 1000);
    return {
      n,
      after: str(o.after, 400),
      topic,
      meaning: str(o.meaning),
      structure: str(o.structure, 100),
      xiaohei: str(o.xiaohei),
      labels,
      file,
      status,
      ...(status === "failed" && error ? { error } : {}),
    };
  });
  shots.sort((a, b) => a.n - b.n);
  return { shots };
}

/** The plan file: null when there is none yet, `{ error }` when it does not parse or check. */
export async function readPlan(dir: string): Promise<Plan | { error: string } | null> {
  const f = Bun.file(join(dir, "plan.json"));
  if (!(await f.exists())) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(await f.text());
  } catch {
    return { error: "plan.json is not valid JSON" };
  }
  try {
    return checkPlan(raw);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function writePlan(dir: string, plan: Plan): Promise<void> {
  await Bun.write(join(dir, "plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
}

/** Width and height from a PNG, JPEG or WebP header; null for anything else. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      const len = dv.getUint16(i + 2);
      // SOF0-SOF15 carry the size, except DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  if (b.length >= 30 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") {
    const kind = String.fromCharCode(...b.slice(12, 16));
    if (kind === "VP8X") return { w: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), h: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) };
    if (kind === "VP8 ") return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
    if (kind === "VP8L") {
      const v = dv.getUint32(21, true);
      return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export type Picture = { file: string; w: number | null; h: number | null; bytes: number; mtime: number };
export type Version = { k: number; file: string; mtime: number };

async function names(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

async function pictureAt(dir: string, rel: string): Promise<Picture | null> {
  const path = join(dir, rel);
  try {
    const st = await lstat(path);
    if (!st.isFile()) return null;
    const head = new Uint8Array(await Bun.file(path).slice(0, 65536).arrayBuffer());
    const size = imageSize(head);
    return { file: rel, w: size?.w ?? null, h: size?.h ?? null, bytes: st.size, mtime: Math.round(st.mtimeMs) };
  } catch {
    return null;
  }
}

/**
 * The current picture of shot `n`: the file the plan names, else another NN-* file in images/ (the
 * script changes the extension when the Space answers with another type).
 */
export async function currentPicture(dir: string, n: number, file?: string): Promise<Picture | null> {
  if (file) {
    const p = await pictureAt(dir, file);
    if (p) return p;
  }
  const other = (await names(join(dir, "images"))).filter((f) => CURRENT_RE.test(f) && f.startsWith(`${nn(n)}-`)).sort();
  for (const f of other) {
    const p = await pictureAt(dir, `images/${f}`);
    if (p) return p;
  }
  return null;
}

/** Shot `n`'s earlier versions, oldest first. */
export async function history(dir: string, n: number): Promise<Version[]> {
  const out: Version[] = [];
  for (const f of await names(join(dir, "images", "history"))) {
    const m = HISTORY_RE.exec(f);
    if (!m || Number(m[1]) !== n) continue;
    const st = await stat(join(dir, "images", "history", f)).catch(() => null);
    if (st?.isFile()) out.push({ k: Number(m[2]), file: `images/history/${f}`, mtime: Math.round(st.mtimeMs) });
  }
  return out.sort((a, b) => a.k - b.k);
}

/**
 * Move every current picture of shot `n` (images/NN-*) into images/history/NN-<k>.<ext> with the
 * next free k. Returns the paths it moved to. Used by the picture script before it writes a new
 * version and by a restore; a redraw never destroys the old picture.
 */
export async function archiveCurrent(dir: string, n: number, after = 0): Promise<string[]> {
  const cur = (await names(join(dir, "images"))).filter((f) => CURRENT_RE.test(f) && f.startsWith(`${nn(n)}-`)).sort();
  if (!cur.length) return [];
  const hist = join(dir, "images", "history");
  await mkdir(hist, { recursive: true });
  let k = (await history(dir, n)).reduce((m, v) => Math.max(m, v.k), after);
  const moved: string[] = [];
  for (const f of cur) {
    k++;
    const to = join(hist, `${nn(n)}-${k}${extname(f).toLowerCase()}`);
    await rename(join(dir, "images", f), to);
    moved.push(to);
  }
  return moved;
}

/**
 * Make version k of shot `n` current again: the current picture goes into history first (as the
 * newest version), then version k moves to the shot's file name (its extension kept). Returns the
 * new current file, relative to `dir`.
 */
export async function restoreVersion(dir: string, shot: Shot, k: number): Promise<string> {
  const all = await history(dir, shot.n);
  const v = all.find((x) => x.k === k);
  if (!v) throw new Error("no such version");
  // Numbers are never reused: the current picture gets one past the highest, the restored one's included.
  const top = all.reduce((m, x) => Math.max(m, x.k), 0);
  // Move it aside first so archiving the current picture cannot take its number.
  const aside = join(dir, "images", "history", `.restore-${nn(shot.n)}-${k}${extname(v.file)}`);
  await rename(join(dir, v.file), aside);
  try {
    await archiveCurrent(dir, shot.n, top);
  } catch (e) {
    await rename(aside, join(dir, v.file)).catch(() => {});
    throw e;
  }
  const rel = `${shot.file.replace(/\.[a-z]+$/i, "")}${extname(v.file).toLowerCase()}`;
  await mkdir(join(dir, "images"), { recursive: true });
  await rename(aside, join(dir, rel));
  return rel;
}

/** A change stamp of what the page shows: plan.json, images/ and images/history/. */
export async function signature(dir: string): Promise<string> {
  const parts: string[] = [];
  const st = await stat(join(dir, "plan.json")).catch(() => null);
  parts.push(st ? `p${st.mtimeMs}:${st.size}` : "p-");
  for (const sub of ["images", "images/history"]) {
    for (const f of (await names(join(dir, sub))).sort()) {
      const s = await stat(join(dir, sub, f)).catch(() => null);
      if (s?.isFile()) parts.push(`${sub}/${f}:${s.mtimeMs}:${s.size}`);
    }
  }
  return parts.join("|");
}

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
export const typeOf = (path: string) => TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";

/**
 * The absolute path of `rel` inside `dir`, or null when it would leave the directory: `..`
 * segments, absolute paths, backslashes, NUL, encoded separators, and symlinks pointing out.
 */
export async function resolveInside(dir: string, rel: string): Promise<string | null> {
  let path: string;
  try {
    path = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (!path || path.includes("\0") || path.includes("\\") || path.startsWith("/")) return null;
  const segs = path.split("/");
  if (segs.some((s) => s === ".." || s === "." || s === "")) return null;
  const root = resolve(dir);
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep)) return null;
  try {
    const [realRoot, realFull] = await Promise.all([realpath(root), realpath(full)]);
    if (realFull !== realRoot && !realFull.startsWith(realRoot + sep)) return null;
    if (!(await lstat(realFull)).isFile()) return null;
    return realFull;
  } catch {
    return null;
  }
}

/** One picture of an item, `rest` relative to the item's images/ directory; only picture types are served. */
export async function servePicture(itemDir: string, rest: string, method: string): Promise<Response> {
  const path = await resolveInside(join(itemDir, "images"), rest);
  if (!path || !TYPES[extname(path).toLowerCase()]) return new Response("Not found", { status: 404 });
  const f = Bun.file(path);
  const headers = { "content-type": typeOf(path), "cache-control": "no-cache", "x-content-type-options": "nosniff", "content-length": String(f.size) };
  return new Response(method === "HEAD" ? null : f, { headers });
}

// ---- zip (stored entries, no compression: PNG is compressed already) ----

function dosTime(ms: number): { time: number; date: number } {
  const d = new Date(ms);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** A .zip of the given files, stored (method 0), names in UTF-8, CRC-32 from Bun.hash.crc32. */
export function zip(entries: { name: string; data: Uint8Array; mtime?: number }[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = Bun.hash.crc32(e.data) >>> 0;
    const { time, date } = dosTime(e.mtime ?? Date.now());
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    chunks.push(local, e.data);
    central.push(cen);
    offset += local.length + e.data.length;
  }
  const cenSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of all) out.set(c, at), (at += c.length);
  return out;
}

/** The download: plan.json and each shot's current picture, under its own name. Null: nothing drawn. */
export async function zipItem(dir: string, plan: Plan): Promise<Uint8Array<ArrayBuffer> | null> {
  const entries: { name: string; data: Uint8Array; mtime?: number }[] = [];
  for (const s of plan.shots) {
    const p = await currentPicture(dir, s.n, s.file);
    if (!p) continue;
    entries.push({ name: basename(p.file), data: new Uint8Array(await Bun.file(join(dir, p.file)).arrayBuffer()), mtime: p.mtime });
  }
  if (!entries.length) return null;
  entries.push({ name: "plan.json", data: new TextEncoder().encode(`${JSON.stringify(plan, null, 2)}\n`) });
  return zip(entries);
}

/** A first title: the article's first heading, else its first words. */
export function titleOf(article: string): string {
  const lines = article.split("\n").map((l) => l.trim()).filter(Boolean);
  const heading = lines.find((l) => /^#{1,6}\s+\S/.test(l));
  const line = (heading ?? lines[0] ?? "").replace(/^[#>*\-\s]+/, "").replace(/[*_`]/g, "").trim();
  const chars = Array.from(line);
  return chars.length > 40 ? `${chars.slice(0, 39).join("")}…` : line;
}
