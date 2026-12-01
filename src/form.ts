/** The new-item form and the composer, checked before anything is stored. */
import { AppError } from "./errors.ts";
import { MAX_SHOTS } from "./files.ts";
import type { ModelOption } from "./space.ts";
import type { Count, Mode } from "./store.ts";

export const LIMITS = {
  article: 60_000,
  fileBytes: 1024 * 1024,
  message: 4_000,
} as const;
export const COUNTS: readonly Count[] = ["auto", "1-3", "4-6", "7-9"];

/** `model`: the person's pick, `runtime/tier`; null: the Space's default. */
export type ItemForm = { article: string; count: Count; mode: Mode; model: string | null };

/** A pick is `runtime/tier` of this machine; `machine:` is refused (an agent chat runs here). */
export const MODEL_PICK = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*$/;

/** Empty is the default (null); anything else must have the shape, at most 100 characters. */
export function parseModel(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > 100 || !MODEL_PICK.test(raw.trim())) throw new AppError("model_invalid");
  return raw.trim();
}

/** With the Space's choices known, a pick must be one of them and available now; unknown choices leave it to the Space. */
export function checkModel(model: string | null | undefined, options: ModelOption[]): void {
  if (model == null || !options.length) return;
  if (!options.some((o) => o.value === model && !o.unavailable)) throw new AppError("model_invalid", 400, model);
}

/** A request body's `model`: undefined when absent (keep the item's pick), null for "" (the default). */
export function parseBodyModel(body: unknown): string | null | undefined {
  if (!body || typeof body !== "object" || !("model" in body)) return undefined;
  return parseModel((body as { model?: unknown }).model);
}

/**
 * The article from the text box, or from a .md / .txt file when the box is empty. Line ends are
 * made `\n`; a BOM goes.
 */
export async function parseItemForm(fd: FormData): Promise<ItemForm> {
  const str = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  let article = str("article");
  const file = fd.get("file");
  if (!article.trim() && file && typeof file !== "string" && file.size > 0) {
    if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new AppError("file_type", 400, file.name);
    if (file.size > LIMITS.fileBytes) throw new AppError("file_too_large", 400, "1 MB");
    article = await file.text();
  }
  article = article.replace(/^﻿/, "").replace(/\r\n?/g, "\n").trim();
  if (!article) throw new AppError("article_missing");
  if (article.length > LIMITS.article) throw new AppError("article_too_long", 400, String(LIMITS.article));
  const count = (str("count") || "auto") as Count;
  if (!COUNTS.includes(count)) throw new AppError("count_invalid");
  const mode = (str("mode") || "confirm") as Mode;
  if (mode !== "confirm" && mode !== "direct") throw new AppError("mode_invalid");
  return { article, count, mode, model: parseModel(str("model")) };
}

export function parseMessage(body: unknown): string {
  const text = body && typeof body === "object" && typeof (body as { text?: unknown }).text === "string" ? (body as { text: string }).text.trim() : "";
  if (!text) throw new AppError("message_empty");
  if (text.length > LIMITS.message) throw new AppError("message_too_long", 400, String(LIMITS.message));
  return text;
}

/** `{ shots: [1, 3] }` for "Draw these": distinct shot numbers, at least one. */
export function parseShots(body: unknown): number[] {
  const raw = body && typeof body === "object" ? (body as { shots?: unknown }).shots : undefined;
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_SHOTS) throw new AppError("shots_invalid");
  const out = [...new Set(raw.map(Number))];
  if (out.some((n) => !Number.isInteger(n) || n < 1 || n > 99)) throw new AppError("shots_invalid");
  return out.sort((a, b) => a - b);
}

/** A shot number from the path. */
export function parseShotNumber(raw: string | undefined): number {
  const n = Number(raw);
  if (!/^\d{1,2}$/.test(raw ?? "") || n < 1) throw new AppError("shot_unknown", 404);
  return n;
}
