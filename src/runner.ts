/**
 * The items and their conversations with the illustrator agent: create one from the form, send a
 * follow-up (free text, "Draw these", Redraw, Retry) into the same session, read each run's events
 * into its message, watch plan.json and images/ while a run is going, stop, delete, restore an
 * earlier picture, and attach again at boot to runs that were going. Everything that changes goes
 * out to the page's event stream through `subscribe`.
 */
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "./errors.ts";
import { currentPicture, history, ITEM_ID, readPlan, restoreVersion, signature, titleOf, writePlan, type Picture, type Plan, type Shot, type Version } from "./files.ts";
import { checkModel, type ItemForm } from "./form.ts";
import { drawMessage, firstMessage, followUpMessage, redrawMessage } from "./prompt.ts";
import { parseEvent, SpaceError, type ModelChoices, type RunStream, type Space } from "./space.ts";
import type { Item, Message, Part, Store } from "./store.ts";

export type ShotView = Shot & { picture: (Picture & { url: string }) | null; versions: (Version & { url: string })[] };
/** What the page shows of one item: the record, the plan with each shot's picture and earlier versions. */
export type ItemView = Item & { plan: ShotView[] | null; planError: string | null };

export type LiveEvent = { type: "item"; item: ItemView } | { type: "message"; message: Message } | { type: "gone"; id: string };

const MAX_PARTS = 400;

export function newId(): string {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => a[b % a.length]).join("");
}

/** The runtime of a `runtime/tier` pick. */
const runtimeOf = (model: string) => model.slice(0, model.indexOf("/"));

/** One turn's call: the pick, its runtime, and whether it starts a new session. */
type Turn = { model: string | null; runtime: string | null; fresh: boolean };

/** Builds a turn's message; `fresh`: the session is new and has none of the conversation. */
type Compose = (plan: Plan | null, fresh: boolean) => string;

export class Illustrate {
  private listeners = new Set<(e: LiveEvent) => void>();
  private reading = new Set<number>();
  private sigs = new Map<string, string>();
  private modelCache: { at: number; value: ModelChoices } | null = null;
  readonly pending = new Set<Promise<void>>();
  private pollMs: number;
  private retryMs: number;

  constructor(
    readonly store: Store,
    readonly dataDir: string,
    readonly space: Space | null,
    readonly agent = "illustrator",
    opts: { pollMs?: number; retryMs?: number } = {},
  ) {
    this.pollMs = opts.pollMs ?? 1500;
    this.retryMs = opts.retryMs ?? 1000;
  }

  dir(id: string): string {
    if (!ITEM_ID.test(id)) throw new AppError("not_found", 404);
    return join(this.dataDir, "items", id);
  }

  subscribe(fn: (e: LiveEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: LiveEvent) {
    for (const fn of this.listeners) {
      try {
        fn(e);
      } catch {
        // a closed stream
      }
    }
  }

  private emitMessage(m: Message) {
    this.emit({ type: "message", message: m });
  }

  private async emitItem(id: string) {
    const v = await this.view(id).catch(() => null);
    if (v) this.emit({ type: "item", item: v });
  }

  must(id: string): Item {
    const d = ITEM_ID.test(id) ? this.store.item(id) : null;
    if (!d) throw new AppError("not_found", 404);
    return d;
  }

  async plan(id: string): Promise<Plan | null> {
    const p = await readPlan(this.dir(id));
    return p && "shots" in p ? p : null;
  }

  /** The item with its plan, each shot's current picture (size read from the file) and its earlier versions. */
  async view(id: string): Promise<ItemView> {
    const item = this.must(id);
    const dir = this.dir(id);
    const p = await readPlan(dir);
    const url = (file: string, mtime: number) => `items/${id}/${file}?v=${mtime}`;
    let plan: ShotView[] | null = null;
    if (p && "shots" in p) {
      plan = [];
      for (const s of p.shots) {
        const pic = await currentPicture(dir, s.n, s.file);
        const versions = (await history(dir, s.n)).map((v) => ({ ...v, url: url(v.file, v.mtime) }));
        plan.push({ ...s, picture: pic ? { ...pic, url: url(pic.file, pic.mtime) } : null, versions });
      }
    }
    return { ...item, plan, planError: p && "error" in p ? p.error : null };
  }

  /**
   * The illustrator's model choices on this machine, as the Space lists them, kept 30 s. Without a
   * Space: none. When the Space does not answer: none, marked `stale` (the page offers only Default).
   */
  async models(): Promise<ModelChoices & { stale?: true }> {
    if (!this.space) return { options: [], defaultRuntime: null };
    const c = this.modelCache;
    if (c && Date.now() - c.at < 30_000) return c.value;
    try {
      const value = await this.space.models(this.agent);
      this.modelCache = { at: Date.now(), value };
      return value;
    } catch {
      return { options: [], defaultRuntime: null, stale: true };
    }
  }

  async create(form: ItemForm): Promise<{ item: ItemView; message: Message }> {
    if (!this.space) throw new AppError("space_unavailable", 503);
    const choices = await this.models();
    checkModel(form.model, choices.options);
    const id = newId();
    const dir = join(this.dataDir, "items", id);
    await mkdir(join(dir, "images"), { recursive: true });
    await mkdir(join(dir, "prompts"), { recursive: true });
    await Bun.write(join(dir, "article.md"), `${form.article}\n`);
    const item = this.store.addItem({ id, title: titleOf(form.article) || "…", count: form.count, mode: form.mode, model: form.model });
    this.store.addMessage({ item: id, role: "user", text: form.article, status: "done" });
    const reply = this.store.addMessage({ item: id, role: "agent", text: "", status: "running", model: item.model });
    await this.emitItem(id);
    const runtime = item.model ? runtimeOf(item.model) : choices.defaultRuntime;
    const m = await this.start(item, reply, (_plan, _fresh) => firstMessage(item, dir), { model: item.model, runtime, fresh: true });
    return { item: await this.view(id), message: m };
  }

  /**
   * Any follow-up: `shown` is what the conversation shows as the person's message. `model`: undefined
   * keeps the item's pick, null clears it (the Space's default), a `runtime/tier` sets it. A session
   * stays on the runtime it started on (the Space refuses a switch): a turn on another runtime starts
   * a new session, whose message says again what the agent needs (`fresh`).
   */
  private async turn(id: string, shown: string, compose: Compose, model?: string | null): Promise<Message> {
    if (!this.space) throw new AppError("space_unavailable", 503);
    this.must(id);
    if (this.store.running(id).length) throw new AppError("busy", 409);
    const choices = await this.models();
    if (model !== undefined) checkModel(model, choices.options);
    let item = this.must(id);
    if (this.store.running(id).length) throw new AppError("busy", 409);
    if (model !== undefined && model !== item.model) item = this.store.patchItem(id, { model });
    const user = this.store.addMessage({ item: id, role: "user", text: shown, status: "done" });
    this.emitMessage(user);
    const reply = this.store.addMessage({ item: id, role: "agent", text: "", status: "running", model: item.model });
    item = this.store.patchItem(id, { status: "running" });
    await this.emitItem(id);
    const runtime = item.model ? runtimeOf(item.model) : choices.defaultRuntime;
    // A known session runtime that differs: a new session. Not known, with an explicit pick: new too, to be safe.
    const fresh = !item.sessionId || (item.sessionRuntime ? !!runtime && runtime !== item.sessionRuntime : !!item.model);
    return this.start(item, reply, compose, { model: item.model, runtime, fresh });
  }

  send(id: string, text: string, model?: string | null): Promise<Message> {
    const dir = this.dir(id);
    return this.turn(id, text, (plan, fresh) => followUpMessage(dir, plan, text, fresh), model);
  }

  /** "Draw these": the shots the person kept; the planned shots not kept are removed from the plan. */
  async draw(id: string, keep: number[], shown: string, model?: string | null): Promise<Message> {
    this.must(id);
    const plan = await this.plan(id);
    if (!plan) throw new AppError("no_plan", 409);
    const known = new Set(plan.shots.map((s) => s.n));
    const bad = keep.find((n) => !known.has(n));
    if (bad !== undefined) throw new AppError("shot_unknown", 400, String(bad));
    const drop = plan.shots.filter((s) => s.status === "planned" && !keep.includes(s.n)).map((s) => s.n);
    const dir = this.dir(id);
    return this.turn(id, shown, (p, fresh) => drawMessage(dir, p, keep, drop, fresh), model);
  }

  /** Redraw (same prompt, new picture) or Retry (a failed shot) of shot `n`. */
  async redraw(id: string, n: number, retry: boolean, shown: string, model?: string | null): Promise<Message> {
    this.must(id);
    const plan = await this.plan(id);
    if (!plan) throw new AppError("no_plan", 409);
    if (!plan.shots.some((s) => s.n === n)) throw new AppError("shot_unknown", 404, String(n));
    const dir = this.dir(id);
    return this.turn(id, shown, (p, fresh) => redrawMessage(dir, p, n, retry, fresh), model);
  }

  /** Make an earlier version of shot `n` current again; the current one goes into history first. */
  async restore(id: string, n: number, k: number): Promise<ItemView> {
    this.must(id);
    if (this.store.running(id).length) throw new AppError("busy", 409);
    const dir = this.dir(id);
    const plan = await this.plan(id);
    if (!plan) throw new AppError("no_plan", 409);
    const shot = plan.shots.find((s) => s.n === n);
    if (!shot) throw new AppError("shot_unknown", 404, String(n));
    if (!(await history(dir, n)).some((v) => v.k === k)) throw new AppError("version_unknown", 404);
    const file = await restoreVersion(dir, shot, k);
    shot.file = file;
    shot.status = "drawn";
    delete shot.error;
    await writePlan(dir, plan);
    this.sigs.set(id, await signature(dir));
    const v = await this.view(id);
    this.emit({ type: "item", item: v });
    return v;
  }

  private async start(item: Item, reply: Message, compose: Compose, turn: Turn): Promise<Message> {
    this.emitMessage(reply);
    const plan = await this.plan(item.id);
    const body = (message: string, sessionId?: string) => ({ message, ...(sessionId ? { sessionId } : {}), ...(turn.model ? { model: turn.model } : {}), permissionMode: "bypassPermissions" });
    let run: RunStream;
    let sessionId = turn.fresh ? undefined : item.sessionId ?? undefined;
    try {
      try {
        run = await this.space!.chat(this.agent, body(compose(plan, !sessionId), sessionId));
      } catch (e) {
        // A session the Space no longer knows: once more, as a new session that is told everything.
        if (!(sessionId && e instanceof SpaceError && (e.status === 404 || (e.status === 400 && /session/i.test(e.message))))) throw e;
        sessionId = undefined;
        run = await this.space!.chat(this.agent, body(compose(plan, true)));
      }
    } catch (e) {
      const busy = e instanceof SpaceError && e.status === 409;
      const done = this.store.finishMessage(reply.id, "failed", busy ? "busy" : "chat_failed", (e as Error).message);
      this.emitMessage(done);
      this.store.patchItem(item.id, { status: plan ? "done" : "failed" });
      await this.emitItem(item.id);
      return done;
    }
    // A new session has no id until its init event; the runtime it runs on is known now.
    const cur = this.store.item(item.id);
    if (cur) {
      if (!sessionId) this.store.patchItem(item.id, { sessionId: null, sessionRuntime: turn.runtime });
      else if (!cur.sessionRuntime && turn.runtime) this.store.patchItem(item.id, { sessionRuntime: turn.runtime });
    }
    const m = this.store.patchMessage(reply.id, { runId: run.runId });
    this.emitMessage(m);
    this.read(m.id, run);
    return m;
  }

  private read(id: number, first: RunStream | null) {
    if (this.reading.has(id)) return;
    this.reading.add(id);
    const p = this.consume(id, first).finally(() => {
      this.reading.delete(id);
      this.pending.delete(p);
    });
    this.pending.add(p);
  }

  /** plan.json and images/ against what was last sent; a change goes to the page. Returns whether it changed. */
  async look(id: string): Promise<boolean> {
    if (!this.store.item(id)) return false;
    const sig = await signature(this.dir(id));
    if (this.sigs.get(id) === sig) return false;
    this.sigs.set(id, sig);
    // The title follows the article's first heading; nothing to do here beyond telling the page.
    await this.emitItem(id);
    return true;
  }

  private async consume(id: number, first: RunStream | null): Promise<void> {
    const start = this.store.message(id);
    if (!start) return;
    const itemId = start.item;
    const before = await signature(this.dir(itemId)).catch(() => "");
    if (!this.sigs.has(itemId)) this.sigs.set(itemId, before);
    let looking = false;
    const watch = setInterval(() => {
      if (looking) return;
      looking = true;
      void this.look(itemId).catch(() => {}).finally(() => (looking = false));
    }, this.pollMs);
    const seen = new Set<string>();
    let run = first;
    let error = "";
    let status = "";
    let ended = false;
    try {
      for (let attempt = 0; attempt < 5 && !ended; attempt++) {
        const m = this.store.message(id);
        if (!m || m.status !== "running" || !m.runId) return;
        if (!run) {
          if (attempt > 0) await Bun.sleep(this.retryMs * attempt);
          try {
            run = await this.space!.attach(this.agent, m.runId, m.lastSeq);
          } catch (e) {
            if (e instanceof SpaceError && e.status === 404) {
              error ||= "interrupted";
              break;
            }
            continue;
          }
        }
        try {
          for await (const ev of run.events) {
            const cur = this.store.message(id);
            if (!cur) return;
            const p = parseEvent(ev.data);
            const patch: Parameters<Store["patchMessage"]>[1] = {};
            if (ev.seq !== null) patch.lastSeq = ev.seq;
            if (p.session) {
              const d = this.store.item(itemId);
              if (d && d.sessionId !== p.session) this.store.patchItem(itemId, { sessionId: p.session });
            }
            let parts: Part[] | null = null;
            if (p.text) {
              parts = [...cur.parts, { k: "text", v: p.text }];
              patch.text = cur.text ? `${cur.text}\n\n${p.text}` : p.text;
            }
            if (p.step && !(p.stepId && seen.has(p.stepId))) {
              if (p.stepId) seen.add(p.stepId);
              parts = [...(parts ?? cur.parts), { k: "step", v: p.step }];
            }
            if (p.result && !cur.text && !patch.text) {
              parts = [...(parts ?? cur.parts), { k: "text", v: p.result }];
              patch.text = p.result;
            }
            if (parts) patch.parts = parts.slice(-MAX_PARTS);
            if (p.error) {
              // The Space's error ends the run; nothing to attach to after it.
              error = p.error;
              status = p.status ?? status;
              ended = true;
            }
            if (p.done) ended = true;
            const keys = Object.keys(patch);
            if (keys.length === 1 && keys[0] === "lastSeq") this.store.patchMessage(id, patch);
            else if (keys.length) this.emitMessage(this.store.patchMessage(id, patch));
          }
        } catch {
          // the stream broke; attach again below
        }
        run = null;
      }
    } finally {
      clearInterval(watch);
    }
    const m = this.store.message(id);
    if (!m || m.status !== "running") return;
    if (!this.store.item(itemId)) return;
    const dir = this.dir(itemId);
    const plan = await readPlan(dir).catch(() => null);
    const valid = !!plan && "shots" in plan;
    const changed = (await signature(dir).catch(() => before)) !== before;
    let done: Message;
    if (status === "stopped") done = this.store.finishMessage(id, "stopped");
    else if (error === "interrupted") done = this.store.finishMessage(id, "failed", "interrupted");
    // The runtime can report an error after the agent finished its work (Codex: "stream ended
    // without turn.completed"): a valid plan the turn wrote or changed counts as done.
    else if ((ended && !error) || (error && valid && changed)) done = valid ? this.store.finishMessage(id, "done") : this.store.finishMessage(id, "failed", "no_plan", plan && "error" in plan ? plan.error : undefined);
    else done = this.store.finishMessage(id, "failed", "chat_failed", error || "the event stream closed before the run ended");
    this.emitMessage(done);
    this.store.patchItem(itemId, { status: valid ? "done" : "failed" });
    this.sigs.delete(itemId);
    await this.look(itemId);
    await this.emitItem(itemId);
  }

  /** At boot: attach again to the runs that were going when the process stopped. */
  resume(): number {
    let n = 0;
    for (const m of this.store.running()) {
      if (!this.space || !m.runId) {
        this.store.finishMessage(m.id, "failed", this.space ? "interrupted" : "space_unavailable");
        this.store.patchItem(m.item, { status: existsSync(join(this.dir(m.item), "plan.json")) ? "done" : "failed" });
        continue;
      }
      this.read(m.id, null);
      n++;
    }
    return n;
  }

  async stop(id: string): Promise<boolean> {
    this.must(id);
    const m = this.store.running(id)[0];
    if (!m) return false;
    if (this.space && m.runId) {
      try {
        await this.space.stop(this.agent, m.runId);
        return true;
      } catch {
        // the run is gone: close the message here
      }
    }
    this.emitMessage(this.store.finishMessage(m.id, "stopped"));
    this.store.patchItem(id, { status: (await this.plan(id)) ? "done" : "failed" });
    await this.emitItem(id);
    return true;
  }

  async remove(id: string): Promise<void> {
    this.must(id);
    await this.stop(id).catch(() => false);
    this.store.removeItem(id);
    this.sigs.delete(id);
    await rm(this.dir(id), { recursive: true, force: true });
    this.emit({ type: "gone", id });
  }
}
