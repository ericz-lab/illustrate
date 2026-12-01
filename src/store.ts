/**
 * The app's records in one SQLite file under the data directory: the items (one article each: what
 * the form said, the agent's session, the run state) and the messages of each item's conversation
 * (the person's, and the agent's reply with its steps and run state). The article text, the plan
 * and the pictures are files in the item's directory (src/files.ts).
 */
import { Database } from "bun:sqlite";

/** How many pictures the person asked for; `auto` lets the skill's own defaults decide. */
export type Count = "auto" | "1-3" | "4-6" | "7-9";
/** `confirm`: the first turn writes the plan and stops; `direct`: it plans and draws at once. */
export type Mode = "confirm" | "direct";
/** `running`: a turn is going; `done`: the last turn ended with a valid plan; `failed`: no plan. */
export type ItemStatus = "running" | "done" | "failed";

export type Item = {
  id: string;
  title: string;
  count: Count;
  mode: Mode;
  status: ItemStatus;
  sessionId: string | null;
  /** The person's pick (`runtime/tier`); null: the Space's default. */
  model: string | null;
  /** The runtime the current session runs on; null: not known yet. */
  sessionRuntime: string | null;
  createdAt: number;
  updatedAt: number;
};

export type MessageStatus = "done" | "running" | "failed" | "stopped";
/** What an agent message shows, in order: its text as written and one line per tool step. */
export type Part = { k: "text" | "step"; v: string };
export type Message = {
  id: number;
  item: string;
  role: "user" | "agent";
  text: string;
  parts: Part[];
  status: MessageStatus;
  error: string | null;
  detail: string | null;
  runId: string | null;
  lastSeq: number;
  /** On an agent message: the `runtime/tier` the turn was asked to run on; null: the default. */
  model: string | null;
  createdAt: number;
  finishedAt: number | null;
};

type ItemRow = { id: string; title: string; count: string; mode: string; status: string; session_id: string | null; model: string | null; session_runtime: string | null; created_at: number; updated_at: number };
type MessageRow = {
  id: number; item: string; role: string; text: string; steps: string; status: string; error: string | null; detail: string | null;
  run_id: string | null; last_seq: number; model: string | null; created_at: number; finished_at: number | null;
};

const itemOf = (r: ItemRow): Item => ({
  id: r.id, title: r.title, count: r.count as Count, mode: r.mode as Mode, status: r.status as ItemStatus,
  sessionId: r.session_id, model: r.model ?? null, sessionRuntime: r.session_runtime ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
});
const messageOf = (r: MessageRow): Message => ({
  id: r.id, item: r.item, role: r.role as Message["role"], text: r.text, parts: JSON.parse(r.steps) as Part[],
  status: r.status as MessageStatus, error: r.error, detail: r.detail, runId: r.run_id, lastSeq: r.last_seq,
  model: r.model ?? null, createdAt: r.created_at, finishedAt: r.finished_at,
});

export type NewItem = Pick<Item, "id" | "title" | "count" | "mode"> & { model?: string | null };

/** Columns added after the first build: added in place to an older file, nothing dropped. */
const ADDED: Record<string, [string, string][]> = {
  items: [["model", "TEXT"], ["session_runtime", "TEXT"]],
  messages: [["model", "TEXT"]],
};

export class Store {
  readonly db: Database;
  constructor(path: string, private now: () => number = Date.now) {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, count TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL,
        session_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        role TEXT NOT NULL, text TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
        error TEXT, detail TEXT, run_id TEXT, last_seq INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, finished_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS messages_item ON messages(item, id);
    `);
    for (const [table, cols] of Object.entries(ADDED)) {
      const have = new Set((this.db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
      for (const [name, type] of cols) if (!have.has(name)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  }

  close() {
    this.db.close();
  }

  addItem(d: NewItem): Item {
    const t = this.now();
    this.db
      .query("INSERT INTO items (id, title, count, mode, status, model, created_at, updated_at) VALUES (?, ?, ?, ?, 'running', ?, ?, ?)")
      .run(d.id, d.title, d.count, d.mode, d.model ?? null, t, t);
    return this.item(d.id)!;
  }

  item(id: string): Item | null {
    const r = this.db.query("SELECT * FROM items WHERE id = ?").get(id) as ItemRow | null;
    return r ? itemOf(r) : null;
  }

  /** Newest first. */
  items(): Item[] {
    return (this.db.query("SELECT * FROM items ORDER BY created_at DESC, rowid DESC").all() as ItemRow[]).map(itemOf);
  }

  patchItem(id: string, p: Partial<Pick<Item, "title" | "status" | "sessionId" | "model" | "sessionRuntime">>): Item {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (p.title !== undefined) sets.push("title = ?"), vals.push(p.title);
    if (p.status !== undefined) sets.push("status = ?"), vals.push(p.status);
    if (p.sessionId !== undefined) sets.push("session_id = ?"), vals.push(p.sessionId);
    if (p.model !== undefined) sets.push("model = ?"), vals.push(p.model);
    if (p.sessionRuntime !== undefined) sets.push("session_runtime = ?"), vals.push(p.sessionRuntime);
    sets.push("updated_at = ?");
    vals.push(this.now());
    this.db.query(`UPDATE items SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    const d = this.item(id);
    if (!d) throw new Error(`no item ${id}`);
    return d;
  }

  removeItem(id: string) {
    this.db.query("DELETE FROM items WHERE id = ?").run(id);
  }

  addMessage(m: { item: string; role: Message["role"]; text: string; status: MessageStatus; model?: string | null }): Message {
    const r = this.db
      .query("INSERT INTO messages (item, role, text, status, model, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .get(m.item, m.role, m.text, m.status, m.model ?? null, this.now(), m.status === "running" ? null : this.now()) as { id: number };
    return this.message(r.id)!;
  }

  message(id: number): Message | null {
    const r = this.db.query("SELECT * FROM messages WHERE id = ?").get(id) as MessageRow | null;
    return r ? messageOf(r) : null;
  }

  messages(item: string): Message[] {
    return (this.db.query("SELECT * FROM messages WHERE item = ? ORDER BY id").all(item) as MessageRow[]).map(messageOf);
  }

  running(item?: string): Message[] {
    const rows = item
      ? this.db.query("SELECT * FROM messages WHERE status = 'running' AND item = ? ORDER BY id").all(item)
      : this.db.query("SELECT * FROM messages WHERE status = 'running' ORDER BY id").all();
    return (rows as MessageRow[]).map(messageOf);
  }

  patchMessage(id: number, p: Partial<Pick<Message, "text" | "parts" | "runId" | "lastSeq">>): Message {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (p.text !== undefined) sets.push("text = ?"), vals.push(p.text);
    if (p.parts !== undefined) sets.push("steps = ?"), vals.push(JSON.stringify(p.parts));
    if (p.runId !== undefined) sets.push("run_id = ?"), vals.push(p.runId);
    if (p.lastSeq !== undefined) sets.push("last_seq = ?"), vals.push(p.lastSeq);
    if (sets.length) this.db.query(`UPDATE messages SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    return this.message(id)!;
  }

  finishMessage(id: number, status: Exclude<MessageStatus, "running">, error?: string, detail?: string): Message {
    this.db
      .query("UPDATE messages SET status = ?, error = ?, detail = ?, finished_at = ? WHERE id = ?")
      .run(status, error ?? null, detail ? detail.slice(0, 1000) : null, this.now(), id);
    return this.message(id)!;
  }
}
