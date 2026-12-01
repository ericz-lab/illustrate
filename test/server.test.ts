import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiRoutes, downloadName, downloadNameUtf8, pictureFiles, sameOrigin } from "../src/api.ts";
import { AppError } from "../src/errors.ts";
import { archiveCurrent, checkPlan, currentPicture, history, imageSize, readPlan, resolveInside, restoreVersion, servePicture, signature, titleOf, zip, type Plan } from "../src/files.ts";
import { checkModel, parseBodyModel, parseItemForm, parseMessage, parseModel, parseShotNumber, parseShots } from "../src/form.ts";
import { drawMessage, firstMessage, followUpMessage, minutesFor, planSummary, redrawMessage } from "../src/prompt.ts";
import { Illustrate } from "../src/runner.ts";
import { choicesOf, parseEvent, sseEvents, SpaceError, toolLine, type ChatStart, type ModelChoices, type RunStream, type Space } from "../src/space.ts";
import { Store, type Item } from "../src/store.ts";
import { blocks, placeShots } from "../public/place.ts";
import { escapeHtml, renderMarkdown } from "../public/md.ts";

let tmp: string;
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), "illustrate-test-"));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** A PNG header (signature + IHDR) of the given size: enough for imageSize and the page. */
function png(w: number, h: number, extra = 0): Uint8Array {
  const b = new Uint8Array(33 + extra);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
}

const shot = (n: number, o: Record<string, unknown> = {}) => ({ n, after: "第一段", topic: `topic ${n}`, meaning: "m", structure: "概念隐喻", xiaohei: "拉线", labels: ["记下来"], file: `images/0${n}-shot.png`, status: "planned", ...o });

const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
      c.close();
    },
  });

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("SSE and events", () => {
  test("sseEvents splits blocks across chunks and keeps ids", async () => {
    const evs = await collect(sseEvents(stream(["id: 1\ndata: {\"a\":1}\n\n: keep", "alive\n\nid: 2\nda", "ta: {\"b\":2}\n\n"])));
    expect(evs).toEqual([
      { seq: 1, data: '{"a":1}' },
      { seq: 2, data: '{"b":2}' },
    ]);
  });

  test("parseEvent reads init, text, tools, result, error, done", () => {
    expect(parseEvent('{"type":"system","subtype":"init","session_id":"s1"}')).toEqual({ session: "s1" });
    const a = parseEvent(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: " Hi " }, { type: "tool_use", id: "t1", name: "Write", input: { file_path: "/x/items/abc/plan.json" } }] } }));
    expect(a).toEqual({ text: "Hi", step: "Writing plan.json", stepId: "t1" });
    expect(parseEvent('{"type":"result","session_id":"s2","is_error":false,"result":"done"}')).toEqual({ session: "s2", result: "done" });
    expect(parseEvent('{"type":"error","error":"boom","status":"stopped"}')).toEqual({ error: "boom", status: "stopped" });
    expect(parseEvent('{"type":"done"}')).toEqual({ done: true });
    expect(parseEvent("nope")).toEqual({});
  });

  test("toolLine names the picture being drawn", () => {
    expect(toolLine("Bash", { command: "zsh -lc 'bun scripts/space-image.ts --prompt-file /d/items/x/prompts/02.txt --out /d/items/x/images/02-lost-notes.png'" })).toBe("Drawing 02-lost-notes.png");
    expect(toolLine("Bash", { command: "ls /a/b/items/x/images" })).toBe("Running ls images");
    expect(toolLine("Read", { file_path: "/a/SKILL.md" })).toBe("Reading SKILL.md");
  });
});

describe("plan.json", () => {
  test("a good plan is checked, sorted and trimmed", () => {
    const p = checkPlan({ shots: [shot(2, { status: "drawn" }), shot(1, { status: "failed", error: " no picture model " }), shot(3, { status: "weird", error: "x" })] });
    expect(p.shots.map((s) => s.n)).toEqual([1, 2, 3]);
    expect(p.shots[0]!.error).toBe("no picture model");
    expect(p.shots[2]!.status).toBe("planned");
    expect(p.shots[2]!.error).toBeUndefined();
  });

  test("bad plans are refused with a reason", () => {
    expect(() => checkPlan({})).toThrow("no shots");
    expect(() => checkPlan({ shots: [shot(1), shot(1)] })).toThrow("twice");
    expect(() => checkPlan({ shots: [shot(1, { topic: "" })] })).toThrow("no topic");
    expect(() => checkPlan({ shots: [shot(1, { file: "images/02-x.png" })] })).toThrow("images/01");
    expect(() => checkPlan({ shots: [shot(1, { file: "../01-x.png" })] })).toThrow("file must be");
    expect(() => checkPlan({ shots: [shot(1, { n: 0 })] })).toThrow("number");
    expect(() => checkPlan({ shots: Array.from({ length: 13 }, (_, i) => shot(i + 1, { file: `images/${String(i + 1).padStart(2, "0")}-a.png` })) })).toThrow("at most");
    expect(checkPlan({ shots: [shot(4, { file: undefined })] }).shots[0]!.file).toBe("images/04-picture.png");
  });

  test("readPlan: none, broken, good", async () => {
    expect(await readPlan(tmp)).toBeNull();
    await writeFile(join(tmp, "plan.json"), "{ half");
    expect(await readPlan(tmp)).toEqual({ error: "plan.json is not valid JSON" });
    await writeFile(join(tmp, "plan.json"), JSON.stringify({ shots: [shot(1)] }));
    expect((await readPlan(tmp)) as Plan).toMatchObject({ shots: [{ n: 1, file: "images/01-shot.png" }] });
  });

  test("titleOf takes the first heading, else the first words", () => {
    expect(titleOf("intro\n\n# 小团队为什么要写下来\n\ntext")).toBe("小团队为什么要写下来");
    expect(titleOf("**Plain** first line")).toBe("Plain first line");
    expect(Array.from(titleOf("长".repeat(80))).length).toBe(40);
  });
});

describe("pictures and history", () => {
  test("imageSize reads PNG, JPEG and WebP headers", () => {
    expect(imageSize(png(1536, 864))).toEqual({ w: 1536, h: 864 });
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x03, 0x60, 0x06, 0x00, 3, 0, 0, 0]);
    expect(imageSize(jpg)).toEqual({ w: 1536, h: 864 });
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode("RIFF"), 0);
    webp.set(new TextEncoder().encode("WEBPVP8X"), 8);
    webp.set([0xff, 0x05, 0x00, 0x5f, 0x03, 0x00], 24);
    expect(imageSize(webp)).toEqual({ w: 1536, h: 864 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  test("archive, history and restore never lose a picture", async () => {
    await mkdir(join(tmp, "images"), { recursive: true });
    const s = checkPlan({ shots: [shot(1, { file: "images/01-shot.png" })] }).shots[0]!;
    expect(await archiveCurrent(tmp, 1)).toEqual([]);
    await writeFile(join(tmp, "images/01-shot.png"), png(10, 10));
    await archiveCurrent(tmp, 1);
    await writeFile(join(tmp, "images/01-shot.png"), png(20, 20));
    await archiveCurrent(tmp, 1);
    await writeFile(join(tmp, "images/01-shot.png"), png(30, 30));
    expect((await history(tmp, 1)).map((v) => v.k)).toEqual([1, 2]);
    expect(await currentPicture(tmp, 1, s.file)).toMatchObject({ file: "images/01-shot.png", w: 30, h: 30 });
    const rel = await restoreVersion(tmp, s, 1);
    expect(rel).toBe("images/01-shot.png");
    expect((await currentPicture(tmp, 1, s.file))!.w).toBe(10);
    // 2 stays, the old current became 3, and 1 is current now.
    expect((await history(tmp, 1)).map((v) => v.k)).toEqual([2, 3]);
    expect(imageSize(new Uint8Array(await Bun.file(join(tmp, "images/history/01-3.png")).arrayBuffer()))).toEqual({ w: 30, h: 30 });
    await expect(restoreVersion(tmp, s, 9)).rejects.toThrow("no such version");
    // Another extension is found too.
    await rm(join(tmp, "images/01-shot.png"));
    await writeFile(join(tmp, "images/01-shot.jpg"), new Uint8Array([0xff, 0xd8]));
    expect((await currentPicture(tmp, 1, s.file))!.file).toBe("images/01-shot.jpg");
  });

  test("servePicture refuses traversal and non-pictures", async () => {
    await mkdir(join(tmp, "item", "images", "history"), { recursive: true });
    await writeFile(join(tmp, "item", "images", "01-a.png"), png(4, 3));
    await writeFile(join(tmp, "item", "images", "history", "01-1.png"), png(4, 3));
    await writeFile(join(tmp, "item", "images", "notes.txt"), "x");
    await writeFile(join(tmp, "item", "plan.json"), "{}");
    await writeFile(join(tmp, "secret.png"), png(1, 1));
    await symlink(join(tmp, "secret.png"), join(tmp, "item", "images", "02-link.png"));
    const dir = join(tmp, "item");
    const ok = await servePicture(dir, "01-a.png", "GET");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect((await servePicture(dir, "history/01-1.png", "GET")).status).toBe(200);
    for (const bad of ["../plan.json", "..%2Fplan.json", "%2e%2e/plan.json", "notes.txt", "02-link.png", "/etc/passwd", "history//01-1.png", "a\\b.png"]) {
      expect((await servePicture(dir, bad, "GET")).status).toBe(404);
    }
    expect(await resolveInside(dir, "images/../plan.json")).toBeNull();
  });

  test("signature changes with plan.json and pictures", async () => {
    const a = await signature(tmp);
    await mkdir(join(tmp, "images"));
    await writeFile(join(tmp, "images", "01-a.png"), png(1, 1));
    const b = await signature(tmp);
    expect(b).not.toBe(a);
    await writeFile(join(tmp, "plan.json"), "{}");
    expect(await signature(tmp)).not.toBe(b);
  });

  test("zip: a stored archive that unzip accepts, CRC-32 correct", async () => {
    expect(Bun.hash.crc32("hello") >>> 0).toBe(0x3610a686);
    const data = zip([
      { name: "01-a.png", data: png(2, 2, 100) },
      { name: "plan.json", data: new TextEncoder().encode('{"shots":[]}\n') },
    ]);
    const path = join(tmp, "out.zip");
    await Bun.write(path, data);
    const p = Bun.spawnSync(["unzip", "-t", path]);
    expect(p.stdout.toString()).toContain("No errors detected");
    const l = Bun.spawnSync(["unzip", "-p", path, "plan.json"]);
    expect(l.stdout.toString()).toBe('{"shots":[]}\n');
  });
});

describe("form", () => {
  const fd = (o: Record<string, string | File>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  test("article from the box or a file; defaults", async () => {
    expect(await parseItemForm(fd({ article: "﻿# T\r\n\r\ntext " }))).toEqual({ article: "# T\n\ntext", count: "auto", mode: "confirm", model: null });
    expect((await parseItemForm(fd({ article: "", file: new File(["# From file"], "a.md"), count: "1-3", mode: "direct" }))).article).toBe("# From file");
  });
  test("errors are codes", async () => {
    const code = async (o: Record<string, string | File>) => {
      try {
        await parseItemForm(fd(o));
        return "ok";
      } catch (e) {
        return (e as AppError).code;
      }
    };
    expect(await code({ article: "  " })).toBe("article_missing");
    expect(await code({ article: "x".repeat(60_001) })).toBe("article_too_long");
    expect(await code({ article: "", file: new File(["x"], "a.pdf") })).toBe("file_type");
    expect(await code({ article: "", file: new File([new Uint8Array(1024 * 1024 + 1)], "a.txt") })).toBe("file_too_large");
    expect(await code({ article: "a", count: "10" })).toBe("count_invalid");
    expect(await code({ article: "a", mode: "now" })).toBe("mode_invalid");
  });
  test("messages, shots and shot numbers", () => {
    expect(parseMessage({ text: " hi " })).toBe("hi");
    expect(() => parseMessage({ text: "" })).toThrow("message_empty");
    expect(() => parseMessage({ text: "x".repeat(4001) })).toThrow("message_too_long");
    expect(parseShots({ shots: [3, 1, 3] })).toEqual([1, 3]);
    expect(() => parseShots({ shots: [] })).toThrow("shots_invalid");
    expect(() => parseShots({ shots: ["a"] })).toThrow("shots_invalid");
    expect(parseShotNumber("3")).toBe(3);
    expect(() => parseShotNumber("0")).toThrow("shot_unknown");
    expect(() => parseShotNumber("1e1")).toThrow("shot_unknown");
  });
});

describe("prompts", () => {
  const item: Item = { id: "abcdefabcdef", title: "t", count: "1-3", mode: "confirm", status: "running", sessionId: null, model: null, sessionRuntime: null, createdAt: 0, updatedAt: 0 };
  test("first message: directory, count, plan-only or plan-and-draw", () => {
    const a = firstMessage(item, "/data/items/abcdefabcdef");
    expect(a).toContain("Item directory (absolute; write only here): /data/items/abcdefabcdef");
    expect(a).toContain("between 1 and 3");
    expect(a).toContain("plan only");
    expect(a).not.toContain("image_gen");
    expect(firstMessage({ ...item, mode: "direct", count: "auto" }, "/d")).toContain("plan and draw");
    expect(firstMessage({ ...item, count: "auto" }, "/d")).toContain("4 to 8");
  });
  test("follow-ups carry the plan summary; draw names kept and removed shots; redraw the command", () => {
    const plan = checkPlan({ shots: [shot(1, { status: "drawn" }), shot(2, { status: "failed", error: "no picture model: x" }), shot(3)] });
    expect(planSummary(plan)).toEqual([
      "Current plan (plan.json; read it again before changing it):",
      "1. topic 1 [drawn (images/01-shot.png)]",
      "2. topic 2 [failed: no picture model: x]",
      "3. topic 3 [planned, not drawn]",
    ]);
    expect(planSummary(null)[0]).toContain("no valid plan.json");
    expect(followUpMessage("/d", plan, "图 2 字太多")).toContain("<<<\n图 2 字太多\n>>>");
    expect(followUpMessage("/d", plan, "x", true)).toContain("new session");
    const d = drawMessage("/d", plan, [1, 3], [2]);
    expect(d).toContain("First remove shot 2 from plan.json");
    expect(d).toContain("Draw shots 1, 3");
    expect(redrawMessage("/d", plan, 1, false)).toContain("--prompt-file /d/prompts/01.txt --out /d/images/01-shot.png");
    expect(redrawMessage("/d", plan, 2, true)).toContain("failed last time (no picture model: x)");
    expect(minutesFor(6)).toBe(10);
  });
});

describe("page helpers", () => {
  test("blocks and placement by the `after` words", () => {
    const art = "# 标题\n第一段，讲为什么。\n还是第一段。\n\n- 列表一\n- 列表二\n\n```\ncode\n```\n\n**第三段**开头的话。";
    const bs = blocks(art);
    expect(bs).toEqual(["# 标题", "第一段，讲为什么。\n还是第一段。", "- 列表一\n- 列表二", "```\ncode\n```", "**第三段**开头的话。"]);
    const at = placeShots(bs, [
      { n: 1, after: "第一段，讲为什么" },
      { n: 2, after: "第三段开头" },
      { n: 3, after: "# 标题" },
      { n: 4, after: "没有这一段" },
      { n: 5, after: "列表二" },
    ]);
    expect([...at.entries()]).toEqual([[1, 1], [2, 4], [3, 0], [4, -1], [5, 2]]);
  });
  test("markdown escapes HTML", () => {
    expect(renderMarkdown("<b>x</b> **y**")).toBe("<p>&lt;b&gt;x&lt;/b&gt; <strong>y</strong></p>");
    expect(escapeHtml(`"'`)).toBe("&quot;&#39;");
  });
  test("download names", () => {
    expect(downloadName("小团队 Write it down!")).toBe("write-it-down.zip");
    expect(downloadName("小团队")).toBe("illustrations.zip");
    expect(downloadNameUtf8("小团队：为什么要写下来")).toBe("小团队：为什么要写下来.zip");
  });
  test("sameOrigin", () => {
    expect(sameOrigin(new Request("http://a/api/items", { method: "POST", headers: { origin: "http://a" } }))).toBe(true);
    expect(sameOrigin(new Request("http://a/api/items", { method: "POST", headers: { origin: "http://b" } }))).toBe(false);
    expect(sameOrigin(new Request("http://a/api/items", { method: "POST", headers: { origin: "null" } }))).toBe(false);
  });
});

// ---- the runner, against a Space that plays back scripted runs ----
const ev = {
  init: (s: string) => JSON.stringify({ type: "system", subtype: "init", session_id: s }),
  text: (t: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: t }] } }),
  write: (path: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: path, name: "Write", input: { file_path: path } }] } }),
  codexEnd: JSON.stringify({ type: "error", error: "Codex stream ended without turn.completed" }),
  done: JSON.stringify({ type: "done" }),
};

/** A Space that plays `script` back; `act` runs between events, as the agent's file writes would. */
const CHOICES: ModelChoices = {
  defaultRuntime: "codex",
  options: [
    { value: "codex/intermediate", runtime: "codex", tier: "intermediate", model: "gpt" },
    { value: "claude/intermediate", runtime: "claude", tier: "intermediate", model: "sonnet" },
    { value: "claude/advanced", runtime: "claude", tier: "advanced", model: "opus" },
    { value: "gemini/advanced", runtime: "gemini", tier: "advanced", model: "g", unavailable: "signed-out" },
  ],
};
function fakeSpace(script: (body: ChatStart, n: number) => (string | (() => Promise<void>))[] | Error): Space & { calls: ChatStart[]; stopped: string[] } {
  const calls: ChatStart[] = [];
  const stopped: string[] = [];
  return {
    calls,
    stopped,
    async models() {
      return CHOICES;
    },
    async chat(_agent, body) {
      const r = script(body, calls.length);
      if (r instanceof Error) throw r;
      calls.push(body);
      return {
        runId: `run-${calls.length}`,
        events: (async function* () {
          let seq = 0;
          for (const x of r) {
            await Bun.sleep(3);
            if (typeof x === "function") await x();
            else yield { seq: ++seq, data: x };
          }
        })(),
      } satisfies RunStream;
    },
    async attach() {
      throw new SpaceError(404, "gone");
    },
    async stop(_a, runId) {
      stopped.push(runId);
    },
  };
}
async function settle(app: Illustrate) {
  while (app.pending.size) await Promise.all([...app.pending]);
}
const dirOf = (body: ChatStart) => /Item directory \(absolute; write only here\): (\S+)/.exec(body.message)![1]!;

describe("runner", () => {
  const form = { article: "# 小团队为什么要写下来\n\n第一段。\n\n第二段。", count: "1-3" as const, mode: "confirm" as const, model: null as string | null };

  test("plan first, then draw the kept shots in the same session; pictures show; restore", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace((body, n) => {
      const dir = dirOf(body);
      if (n === 0)
        return [ev.init("s1"), ev.write(`${dir}/plan.json`), async () => void (await writeFile(join(dir, "plan.json"), JSON.stringify({ shots: [shot(1), shot(2)] }))), ev.text("Two pictures."), ev.done];
      return [
        ev.init("s1"),
        async () => {
          await writeFile(join(dir, "images", "01-shot.png"), png(1536, 864));
          await writeFile(join(dir, "plan.json"), JSON.stringify({ shots: [shot(1, { status: "drawn" })] }));
        },
        ev.text("Drew one."),
        // Codex's ending: an error after the work is done.
        ev.codexEnd,
      ];
    });
    const app = new Illustrate(store, tmp, space, "illustrator", { pollMs: 5 });
    const seen: string[] = [];
    app.subscribe((e) => seen.push(e.type));
    const { item } = await app.create(form);
    expect(space.calls[0]!.permissionMode).toBe("bypassPermissions");
    expect(await Bun.file(join(tmp, "items", item.id, "article.md")).text()).toBe(`${form.article}\n`);
    expect(item.title).toBe("小团队为什么要写下来");
    await settle(app);
    let v = await app.view(item.id);
    expect(v.status).toBe("done");
    expect(v.sessionId).toBe("s1");
    expect(v.plan!.map((s) => s.status)).toEqual(["planned", "planned"]);
    expect(store.messages(item.id).map((m) => [m.role, m.status])).toEqual([["user", "done"], ["agent", "done"]]);

    await app.draw(item.id, [1], "画图 1");
    expect(space.calls[1]!.sessionId).toBe("s1");
    expect(space.calls[1]!.message).toContain("First remove shot 2");
    await settle(app);
    v = await app.view(item.id);
    expect(v.status).toBe("done");
    expect(store.messages(item.id).at(-1)!.status).toBe("done");
    expect(store.messages(item.id).at(-2)!.text).toBe("画图 1");
    expect(v.plan![0]!.picture).toMatchObject({ w: 1536, h: 864, file: "images/01-shot.png" });
    expect(v.plan![0]!.picture!.url).toMatch(new RegExp(`^items/${item.id}/images/01-shot\\.png\\?v=\\d+$`));
    expect(seen).toContain("item");

    // A picture is redrawn by hand here (the script's job): the old one is in history, then restored.
    const dir = app.dir(item.id);
    await archiveCurrent(dir, 1);
    await writeFile(join(dir, "images", "01-shot.png"), png(100, 50));
    v = await app.view(item.id);
    expect(v.plan![0]!.versions.map((x) => x.k)).toEqual([1]);
    v = await app.restore(item.id, 1, 1);
    expect(v.plan![0]!.picture!.w).toBe(1536);
    expect(v.plan![0]!.versions.map((x) => x.k)).toEqual([2]);
    expect(v.plan![0]!.versions[0]!.file).toBe("images/history/01-2.png");
    await expect(app.restore(item.id, 1, 7)).rejects.toMatchObject({ code: "version_unknown" });
    await expect(app.draw(item.id, [9], "x")).rejects.toMatchObject({ code: "shot_unknown" });
    store.close();
  });

  test("a turn without a plan fails with no_plan; a busy item refuses a second turn; a plain failure is chat_failed", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const space = fakeSpace((_b, n) => (n === 0 ? [ev.init("s"), async () => gate, ev.done] : [ev.init("s"), ev.codexEnd]));
    const app = new Illustrate(store, tmp, space, "illustrator", { pollMs: 5 });
    const { item } = await app.create(form);
    await expect(app.send(item.id, "again")).rejects.toMatchObject({ code: "busy", status: 409 });
    await expect(app.restore(item.id, 1, 1)).rejects.toMatchObject({ code: "busy" });
    release();
    await settle(app);
    expect(store.messages(item.id).at(-1)).toMatchObject({ status: "failed", error: "no_plan" });
    expect(store.item(item.id)!.status).toBe("failed");
    // An error with nothing written: the error stands.
    await app.send(item.id, "try again");
    expect(space.calls[1]!.message).toContain("no valid plan.json");
    await settle(app);
    expect(store.messages(item.id).at(-1)).toMatchObject({ status: "failed", error: "chat_failed" });
    store.close();
  });

  test("the Space refusing a turn leaves a failed message; no Space is space_unavailable", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const app = new Illustrate(store, tmp, fakeSpace(() => new SpaceError(501, "runtime codex is not configured")), "illustrator");
    const { message } = await app.create(form);
    expect(message).toMatchObject({ status: "failed", error: "chat_failed" });
    expect(message.detail).toContain("not configured");
    const none = new Illustrate(store, tmp, null);
    await expect(none.create(form)).rejects.toMatchObject({ code: "space_unavailable" });
    store.close();
  });

  test("stop, delete, resume", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const space = fakeSpace(() => [ev.init("s"), async () => gate, JSON.stringify({ type: "error", error: "stopped", status: "stopped" })]);
    const app = new Illustrate(store, tmp, space, "illustrator", { pollMs: 5 });
    const { item } = await app.create(form);
    expect(await app.stop(item.id)).toBe(true);
    expect(space.stopped).toEqual(["run-1"]);
    release();
    await settle(app);
    expect(store.messages(item.id).at(-1)!.status).toBe("stopped");
    await app.remove(item.id);
    expect(store.item(item.id)).toBeNull();
    expect(await Bun.file(join(tmp, "items", item.id, "article.md")).exists()).toBe(false);
    // A run left running with no Space to attach to closes at boot.
    store.addItem({ id: "zzzzzzzzzzzz", title: "x", count: "auto", mode: "confirm" });
    const m = store.addMessage({ item: "zzzzzzzzzzzz", role: "agent", text: "", status: "running" });
    store.patchMessage(m.id, { runId: "r" });
    expect(new Illustrate(store, tmp, null).resume()).toBe(0);
    expect(store.message(m.id)!.error).toBe("space_unavailable");
    store.close();
  });
});

describe("routes", () => {
  test("error codes, the zip and the pictures", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace((body) => {
      const dir = dirOf(body);
      return [ev.init("s"), async () => {
        await writeFile(join(dir, "plan.json"), JSON.stringify({ shots: [shot(1, { status: "drawn" }), shot(2)] }));
        await writeFile(join(dir, "images", "01-shot.png"), png(16, 9));
      }, ev.done];
    });
    const app = new Illustrate(store, tmp, space, "illustrator", { pollMs: 5 });
    const routes = apiRoutes(app) as unknown as Record<string, Record<string, (r: Request & { params: Record<string, string> }) => Promise<Response>>>;
    const call = (path: string, method: string, params: Record<string, string>, body?: BodyInit, headers: Record<string, string> = {}) =>
      routes[path]![method]!(Object.assign(new Request(`http://app${path}`, { method, body, headers }), { params }));
    const fd = new FormData();
    fd.set("article", "");
    let r = await call("/api/items", "POST", {}, fd);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ ok: false, error: "article_missing" });
    r = await call("/api/items", "POST", {}, fd, { origin: "http://evil" });
    expect((await r.json()).error).toBe("cross_origin");
    const ok = new FormData();
    ok.set("article", "# T\n\n第一段");
    r = await call("/api/items", "POST", {}, ok);
    expect(r.status).toBe(202);
    const id = ((await r.json()) as { item: { id: string } }).item.id;
    await settle(app);
    r = await call("/api/items/:id", "GET", { id });
    const got = (await r.json()) as { item: { plan: unknown[] }; messages: unknown[] };
    expect(got.item.plan.length).toBe(2);
    expect((await call("/api/items/:id", "GET", { id: "nope" })).status).toBe(404);
    r = await call("/api/items/:id/download", "GET", { id });
    expect(r.headers.get("content-type")).toBe("application/zip");
    const zipPath = join(tmp, "dl.zip");
    await Bun.write(zipPath, await r.arrayBuffer());
    const list = Bun.spawnSync(["unzip", "-l", zipPath]).stdout.toString();
    expect(list).toContain("01-shot.png");
    expect(list).toContain("plan.json");
    r = await call("/api/items/:id/draw", "POST", { id }, JSON.stringify({ shots: [] }), { "content-type": "application/json" });
    expect((await r.json()).error).toBe("shots_invalid");
    r = await call("/api/items/:id/shots/:n/restore", "POST", { id, n: "1" }, JSON.stringify({ version: 3 }), { "content-type": "application/json" });
    expect((await r.json()).error).toBe("version_unknown");
    r = await call("/api/items/:id/shots/:n/redraw", "POST", { id, n: "5" }, "{}", { "content-type": "application/json" });
    expect((await r.json()).error).toBe("shot_unknown");
    const pic = await pictureFiles(app, new Request(`http://app/items/${id}/images/01-shot.png`));
    expect(pic!.status).toBe(200);
    expect((await pictureFiles(app, new Request(`http://app/items/${id}/images/..%2Fplan.json`)))!.status).toBe(404);
    expect((await pictureFiles(app, new Request(`http://app/items/aaaaaaaaaaaa/images/01-shot.png`)))!.status).toBe(404);
    expect(await pictureFiles(app, new Request(`http://app/other`))).toBeNull();
    store.close();
  });
});

describe("the picture script", () => {
  const script = join(import.meta.dir, "..", "scripts", "space-image.ts");
  async function run(args: string[], env: Record<string, string>) {
    const p = Bun.spawn(["bun", script, ...args], { env: { PATH: process.env.PATH ?? "", HOME: tmp, ...env }, stdout: "pipe", stderr: "pipe" });
    const out = await new Response(p.stdout).text();
    return { code: await p.exited, json: JSON.parse(out.trim().split("\n").pop() || "{}") as Record<string, unknown> };
  }

  test("draws through the Space, archives the old picture, reports a missing picture model", async () => {
    const seen: { tag?: string; images?: unknown[] }[] = [];
    let answer: () => Response = () => Response.json({ ok: true, images: [{ type: "image/png", data: Buffer.from(png(1536, 864)).toString("base64") }] });
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        expect(req.headers.get("authorization")).toBe("Bearer tok");
        seen.push((await req.json()) as { tag?: string });
        return answer();
      },
    });
    try {
      const env = { SPACE_API_URL: `http://127.0.0.1:${server.port}`, SPACE_APP_TOKEN: "tok" };
      const item = join(tmp, "item");
      await mkdir(join(item, "prompts"), { recursive: true });
      await writeFile(join(item, "prompts", "01.txt"), "Generate one standalone 16:9 horizontal Chinese article illustration.");
      const out = join(item, "images", "01-notes.png");
      let r = await run(["--prompt-file", join(item, "prompts", "01.txt"), "--out", out], env);
      expect(r.code).toBe(0);
      expect(r.json).toMatchObject({ ok: true, file: out, width: 1536, height: 864, archived: [] });
      expect(seen[0]!.tag).toBe("illustration");
      r = await run(["--prompt-file", join(item, "prompts", "01.txt"), "--out", out, "--ref", out], env);
      expect(r.json).toMatchObject({ ok: true, archived: [join(item, "images", "history", "01-1.png")] });
      expect(seen[1]!.images!.length).toBe(1);
      expect(await readdir(join(item, "images", "history"))).toEqual(["01-1.png"]);
      answer = () => Response.json({ ok: false, error: "runtime claude cannot make pictures" }, { status: 400 });
      r = await run(["--prompt-file", join(item, "prompts", "01.txt"), "--out", out], env);
      expect(r.code).toBe(1);
      expect(String(r.json.error)).toStartWith("no picture model");
      expect(String(r.json.error)).toContain("runtime claude cannot make pictures");
      // A failure leaves the current picture where it was.
      expect(await readdir(join(item, "images", "history"))).toEqual(["01-1.png"]);
      expect(await Bun.file(out).exists()).toBe(true);
      r = await run(["--prompt-file", join(item, "prompts", "01.txt"), "--out", join(item, "x.png")], env);
      expect(String(r.json.error)).toContain("--out must be");
      r = await run(["--prompt-file", join(item, "prompts", "01.txt"), "--out", out], {});
      expect(String(r.json.error)).toContain("SPACE_API_URL");
    } finally {
      server.stop(true);
    }
  });
});

describe("model pick", () => {
  test("choicesOf keeps this machine's options of this agent", () => {
    const body = { agents: [
      { id: "illustrate/illustrator", peer: "x", modelOptions: [{ value: "a/b", runtime: "a", tier: "b" }] },
      { id: "illustrate/illustrator", runtime: "codex", modelOptions: [
        { value: "codex/advanced", runtime: "codex", tier: "advanced", model: "gpt" },
        { value: "mac:claude/advanced", runtime: "claude", tier: "advanced", machine: "mac" },
        { value: "claude/advanced", runtime: "claude", tier: "advanced", model: "opus", unavailable: "signed-out" },
      ] },
    ] };
    expect(choicesOf(body, "illustrate/illustrator")).toEqual({ defaultRuntime: "codex", options: [
      { value: "codex/advanced", runtime: "codex", tier: "advanced", model: "gpt" },
      { value: "claude/advanced", runtime: "claude", tier: "advanced", model: "opus", unavailable: "signed-out" },
    ] });
    expect(choicesOf({ agents: [] }, "illustrate/illustrator")).toEqual({ options: [], defaultRuntime: null });
    expect(() => choicesOf({}, "x")).toThrow("no agent list");
  });

  test("parse and check a pick", () => {
    expect(parseModel("")).toBeNull();
    expect(parseModel("claude/advanced")).toBe("claude/advanced");
    expect(() => parseModel("mac:claude/advanced")).toThrow("model_invalid");
    expect(parseBodyModel({})).toBeUndefined();
    expect(parseBodyModel({ model: "" })).toBeNull();
    expect(() => checkModel("gemini/advanced", CHOICES.options)).toThrow("model_invalid");
    expect(() => checkModel("nope/x", CHOICES.options)).toThrow("model_invalid");
    expect(() => checkModel("claude/advanced", CHOICES.options)).not.toThrow();
    expect(() => checkModel("anything/x", [])).not.toThrow();
  });

  test("the pick goes with every turn; same runtime keeps the session, another starts a new one", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace((body, n) => {
      const dir = dirOf(body);
      return [ev.init(`s${n}`), async () => void (await writeFile(join(dir, "plan.json"), JSON.stringify({ shots: [shot(1)] }))), ev.done];
    });
    const app = new Illustrate(store, tmp, space, "illustrator", { pollMs: 5 });
    await expect(app.create({ article: "a", count: "auto", mode: "confirm", model: "gemini/advanced" })).rejects.toMatchObject({ code: "model_invalid" });
    const { item } = await app.create({ article: "a", count: "auto", mode: "confirm", model: "claude/advanced" });
    expect(space.calls[0]!.model).toBe("claude/advanced");
    await settle(app);
    expect(store.item(item.id)).toMatchObject({ model: "claude/advanced", sessionRuntime: "claude", sessionId: "s0" });
    // No pick sent: the item's pick, same session.
    await app.send(item.id, "more");
    expect(space.calls[1]).toMatchObject({ model: "claude/advanced", sessionId: "s0" });
    await settle(app);
    // Another tier of the same runtime: same session.
    await app.draw(item.id, [1], "draw", "claude/intermediate");
    expect(space.calls[2]).toMatchObject({ model: "claude/intermediate", sessionId: "s1" });
    await settle(app);
    // Back to the default (codex here): a new session that is told everything.
    await app.send(item.id, "again", null);
    expect(space.calls[3]!.model).toBeUndefined();
    expect(space.calls[3]!.sessionId).toBeUndefined();
    expect(space.calls[3]!.message).toContain("new session");
    await settle(app);
    expect(store.item(item.id)).toMatchObject({ model: null, sessionRuntime: "codex" });
    expect(store.messages(item.id).filter((m) => m.role === "agent").map((m) => m.model)).toEqual(["claude/advanced", "claude/advanced", "claude/intermediate", null]);
    store.close();
  });
});
