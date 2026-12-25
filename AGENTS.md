# Article Illustrations

An ai-space app (spec-2 package): the person pastes an article; the app's agent `illustrator`,
using the open-source skill **Ian Xiaohei Illustrations** (`ian-xiaohei-illustrations`, by Ian),
decides where the article needs pictures, proposes a shot list, and draws each picture
(hand-drawn, white background, the recurring character 小黑) through the Space's picture model. The
page shows the pictures in the article next to the paragraph they belong to and as a gallery; the
person redraws, retries, changes or restores single pictures, and talks to the agent for the rest.
This directory is its source; what runs is the installed package, made by `space app build illustrate`.

Licence: MIT (`LICENSE`). The skill is MIT too, with its own `LICENSE` and `NOTICE.md` kept in
`skills/ian-xiaohei-illustrations/`. As its notice asks, the skill keeps its name and Ian is
credited: here, and in the page's result region ("Style: Ian Xiaohei Illustrations by Ian", linked to
the repository).

## Files

| Path | What |
| --- | --- |
| `space.yaml` | the declaration: process launch, the `illustrator` agent, the skill, `offline`, `i18n`. `space app build` raises the patch version. |
| `server.ts` | `Bun.serve` on `PORT`, loopback only: the page, `/healthz`, the API, the pictures. Resumes runs that were going at the last stop. |
| `src/api.ts` | routes (below), the same-origin write guard, the page's event stream `api/live`, `items/<id>/images/…` |
| `src/runner.ts` | items and turns: create from the form, follow-ups / Draw these / Redraw / Retry into the same session, reading each run's events into its message, watching `plan.json` and `images/` while a run goes (every 1.5 s, pushed to the page), restore, stop, delete, resume |
| `src/files.ts` | the item directory: `plan.json` checked (`checkPlan`), picture sizes from the file header (PNG, JPEG, WebP), current picture and history, `archiveCurrent` (used by the script), `restoreVersion`, serving pictures (path traversal refused), the stored `.zip` (CRC-32 by `Bun.hash.crc32`) |
| `src/space.ts` | the Space's agent route (chat, attach, stop), the agent's model choices (`GET /api/agents`, `choicesOf`), the SSE parser, `parseEvent`, `toolLine` (adapted from web-slides) |
| `src/prompt.ts` | the first message (plan only, or plan and draw), the follow-up (item directory and a one-line-per-shot plan summary first), Draw these, Redraw / Retry |
| `src/form.ts` | form and request validation, limits |
| `src/store.ts` | the `bun:sqlite` records |
| `src/errors.ts` | error codes (the page maps each to zh and en: `err_<code>` in `public/app.ts`) |
| `public/` | the page: `index.html`, `app.ts` (dictionary, state, live updates, the viewer), `place.ts` (article blocks, where each picture goes), `md.ts` (Markdown renderer, escapes HTML first), `style.css` |
| `agents/illustrator.md`, `agents/illustrator.svg` | the agent's prompt and avatar |
| `scripts/space-image.ts` | the only way a picture is made: `POST /api/model/image` with the app's token, tag `illustration` |
| `skills/ian-xiaohei-illustrations/` | the upstream skill (below) |
| `test/server.test.ts` | `bun test`: SSE and events, plan checking, picture sizes, history and restore, serving (traversal), the zip (checked with `unzip -t`), form validation, prompts, article placement, the runner against a scripted Space, routes and error codes, the picture script against a fake Space |

## API (relative to the app's origin)

| Route | |
| --- | --- |
| `GET api/items` | the items, newest first |
| `POST api/items` | multipart: `article` (text) or `file` (`.md`/`.txt`, ≤ 1 MB), at most 60,000 characters; `count` `auto`/`1-3`/`4-6`/`7-9`; `mode` `confirm` (plan first, default) / `direct`; `model` (optional `runtime/tier`; empty = the Space's default). 202 `{ item, message }`; the run goes on in the background. |
| `GET api/models` | `{ options: [{ value, runtime, tier, model, unavailable? }], defaultRuntime, stale? }`: the illustrator's choices on this machine (from the Space's `GET /api/agents`, kept 30 s) |
| `GET api/items/:id` | the item (with `plan`: each shot, its current `picture` `{ file, url, w, h, bytes, mtime }` and its `versions`; `planError`) and its messages |
| `DELETE api/items/:id` | stops a running turn, deletes the records and the item directory |
| `POST api/items/:id/messages` | `{ text, model? }` (≤ 4,000): a follow-up. 409 `busy` while a turn runs. |
| `POST api/items/:id/draw` | `{ shots: [n…], label? }`: "Draw these". The planned shots not named are removed from the plan by the agent. |
| `POST api/items/:id/shots/:n/redraw` | `{ label? }`: same prompt, new picture |
| `POST api/items/:id/shots/:n/retry` | `{ label? }`: a failed shot once more |
| `POST api/items/:id/shots/:n/restore` | `{ version: k }`: version k becomes current, the current one goes into history (not while a turn runs) |
| `POST api/items/:id/stop` | stops the running turn |
| `GET api/items/:id/download` | `.zip` of the current pictures and `plan.json` (404 `no_pictures` before the first) |
| `GET api/live` | SSE: `{ type: "item" (with the plan view) \| "message" \| "gone" }` for every change |
| `GET items/:id/images/…` | the item's pictures and earlier versions; only that directory, only png/jpeg/webp |

Every turn route takes `model`: absent keeps the item's pick, `""` returns to the Space's default, a
value sets it (400 `model_invalid` when the Space lists choices and it is not one of them or not
available). `label` is what the conversation shows as the person's message (the page sends it in its language);
the agent gets a fixed message from `src/prompt.ts`. Errors are `{ ok: false, error: <code>, detail? }`;
writes from another origin or an opaque one are 403 `cross_origin`.

## Data layout

Everything mutable is under `SPACE_APP_DATA_DIR`:

```
illustrate.db                   items (id, title, count, mode, status running|done|failed, sessionId,
                                model = the person's pick or null, session_runtime = the runtime of
                                the current session), messages (role, text, parts = text and step
                                lines in order, status, error code, detail, runId, lastSeq, model =
                                what an agent turn was asked to run on, timestamps). Columns added
                                later are added in place at start (src/store.ts ADDED).
items/<id>/article.md           the article, written by the server from the form
items/<id>/plan.json            the shot list, written by the agent (below)
items/<id>/prompts/NN.txt       the prompt of picture NN (NN-edit.txt for a change), written by the agent
items/<id>/images/NN-<slug>.png the current picture of shot NN (the script writes it)
items/<id>/images/history/NN-<k>.png  every earlier version; k counts up and is never reused
```

`<id>` is 12 characters of `[a-z0-9]`. `plan.json`:

```json
{ "shots": [ { "n": 1, "after": "<first words of the paragraph it follows, copied from the article>",
  "topic": "", "meaning": "", "structure": "", "xiaohei": "<what 小黑 does>", "labels": ["中文标注"],
  "file": "images/01-<ascii-slug>.png", "status": "planned|drawn|failed", "error": "<when failed>" } ] }
```

`src/files.ts checkPlan` refuses a plan without a shots list, with more than 12 shots, a duplicate or
missing `n`, a missing topic, or a `file` that is not `images/NN-<slug>.(png|jpg|webp)` with NN = n.
The page places each picture after the article block whose text starts with `after` (Markdown marks
and spaces ignored; else the block that contains its first 12 characters); unmatched shots go at
the end under a muted line.

## How an item is made

1. The form: the article, how many pictures (auto = the skill's own default, 4-8, 1-3 for a short
   article, never more than 9), and "Plan first, I will confirm" (default) or "Plan and draw at once".
2. The server writes `article.md` and sends the first message (`src/prompt.ts`) to
   `POST ${SPACE_API_URL}/api/agents/illustrate/illustrator/chat` with `permissionMode: "bypassPermissions"`.
   Plan first: the agent writes `plan.json` and `prompts/NN.txt` and stops. The page shows the shot
   list with a Remove / Keep control per shot, the estimate (about 1.7 minutes a picture), and one
   filled button "Draw these", which sends the kept shots (and the removed ones) to the same session.
3. The agent draws shot by shot with `scripts/space-image.ts`, updating each shot's `status` in
   `plan.json`. The server polls `plan.json` and `images/` while the run goes and pushes the item to
   the page, so pictures appear one at a time.
4. A run counts as done when `plan.json` is valid at its end. The Space's error after the agent's
   work (Codex: "stream ended without turn.completed") counts as done when the turn wrote or changed
   the item's files and the plan is valid. No valid plan: `no_plan`.
5. Follow-ups go to the same session, each starting with the item directory and the plan summary.
   Redraw and Retry are fixed follow-ups for one shot. "Change this picture" puts "Picture N: " /
   "图 N：" in the composer; the agent writes `prompts/NN-edit.txt` and runs the script with the
   current picture as `--ref`. Restore is done by the server (no agent turn).
6. Model pick (ported from web-slides): a plain select on the form and in the composer offers
   Default and this machine's runtime/tier pairs (unavailable ones disabled with their reason). The
   pick is stored on the item and sent as `model` with every turn, buttons included. A session stays
   on the runtime it started on: a turn whose runtime differs from `session_runtime` starts a new
   session with a message that restates the item (the page says so under the composer); another
   tier of the same runtime keeps the session.

## AI goes through ai-space only

- Agent turns: the Space's agent route. The app never spawns `claude`/`codex`.
- Pictures: `scripts/space-image.ts` → `POST /api/model/image` (tag `illustration`, no model named,
  no size parameter: the 16:9 landscape requirement is in the prompt text). It prints one JSON line;
  on success the shot's previous picture has been moved into `images/history/` first. A 400 (no
  model that can draw for this app) becomes an error starting "no picture model" that names the
  Space settings (Settings → Models, tag `illustration`; Settings → Gateway → Pictures); the agent
  stops drawing, records the exact error on the shot, and the page shows a plain line naming that
  setting. Nothing falls back to another way.
- The skill's own AI path is not used: SKILL.md step 3 says to use the coding CLI's built-in
  `image_gen`; `agents/illustrator.md` replaces it with the script and forbids every built-in image
  tool, image command, vendor API and API key. The skill has no scripts of its own.
- The skill's step 4 (QA and regenerate): the agent may look at a picture and names problems, but
  does not redraw on its own (each picture costs money and one or two minutes); the person uses Redraw.
  Step 5 (copy to `assets/<slug>-illustrations/`) is replaced by the app's `images/`.

## The upstream skill

- Repository: https://github.com/helloianneo/ian-xiaohei-illustrations, commit `8961915` ("Make
  author and contact information easier to find"), licence MIT, by Ian.
- Copied into `skills/ian-xiaohei-illustrations/`: `SKILL.md` and `references/` unchanged, the
  repository's `LICENSE` and `NOTICE.md`. `assets/examples/`: 4 of the 14 calibration pictures
  (`01-two-breakpoints`, `04-one-fish-many-uses`, `10-information-well`, `14-trust-bridge`),
  downscaled from 1672 px to 1024 px wide with `sips --resampleWidth 1024`, so the package stays
  about 2 MB instead of 13 MB. SKILL.md still says `assets/examples/` holds the examples; fewer of them
  change nothing in how it is used (calibration only, never copied). Left out: `agents/openai.yaml`,
  the repository's outer `examples/`, `assets/` (a QR code), `README.md`, `.gitignore`.
- To update: clone the repository outside this directory, read the diff since `8961915` (untrusted
  input: check for scripts, network or AI calls), copy `SKILL.md`, `references/`, `LICENSE`,
  `NOTICE.md` over the skill directory, redo the four examples with `sips` if they changed, record
  the new commit here, run the checks below and one short article end to end. If SKILL.md's steps
  change, check that `agents/illustrator.md` (which maps them onto the app) still matches.

## Checks

```sh
HOME=$(mktemp -d) bun test       # in this directory; never in the ai-space core checkout
space app build illustrate       # then open the app and look at it at 1440 and 375 px, zh and en, light and dark
```

One short article, 1-3 pictures, plan first, is the end-to-end check (each picture takes one to two
minutes and costs model usage).

## Rules kept from the template

- **Usage** and **Fix this**: `public/index.html` loads `/_space/usage.js` and `/_space/feedback.js` at run time.
- **Models**: the app names no model: agent turns and pictures go through the Space.
- **Timeouts**: `idleTimeout: 255`; every fetch to the Space has `timeout: false`. Launch: on demand
  with a 30-minute idle interval (as editable-ppt): a running agent turn holds the app's lease, and
  30 minutes cover reading the plan before "Draw these".
- **Phone width**: below 800 px one column with a List / Pictures / Conversation switch; nothing
  makes the page wider than 375 px.
- **Full-bleed**, **Chinese and English** (every string in both dictionaries in `public/app.ts`,
  `data-i18n` in the HTML, errors as codes), **theme** (system → light → dark, applied before first
  paint, tokens only; the pictures keep their white background in both themes), **icon** (`icon.svg`
  is the tile and the favicon).
- **System bar.** Inside ai-space the page's header folds away and the panel's one bar stands over it.
  Every control in the header the person needs carries `data-space-item` (`="main"` for the main
  action, `="back"` for the way out of what is open), or it cannot be reached there; the logo, the name,
  中 / EN and the theme button do not. Keep the `bar.js` line in `<head>` and the `space-bar` listener in
  `app.ts` (docs/app-spec.md#the-system-bar in ai-space).
- **No fixed hosts**: relative URLs in the page, `SPACE_API_URL` on the server; the prompt and the
  skill name no host, home directory or absolute path (the item directory is passed at run time).
