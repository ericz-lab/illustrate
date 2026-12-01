/**
 * Every failure the API reports is a code, never page text: the page maps each code to Chinese and
 * English (public/app.ts, `err_<code>`). `detail` carries machine facts (a limit, what the Space said).
 */
export type ErrorCode =
  | "bad_request"
  | "article_missing"
  | "article_too_long"
  | "file_type"
  | "file_too_large"
  | "count_invalid"
  | "mode_invalid"
  | "model_invalid"
  | "message_empty"
  | "message_too_long"
  | "shots_invalid"
  | "shot_unknown"
  | "version_unknown"
  | "no_plan"
  | "no_pictures"
  | "not_found"
  | "busy"
  | "space_unavailable"
  | "chat_failed"
  | "interrupted"
  | "cross_origin"
  | "internal";

export class AppError extends Error {
  constructor(readonly code: ErrorCode, readonly status = 400, readonly detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

export function errorResponse(e: unknown): Response {
  if (e instanceof AppError) return Response.json({ ok: false, error: e.code, ...(e.detail ? { detail: e.detail } : {}) }, { status: e.status });
  console.error(e);
  return Response.json({ ok: false, error: "internal" }, { status: 500 });
}
