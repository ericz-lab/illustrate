// Relative URLs only: ai-space serves the app under an origin of its own.
import { escapeHtml, renderMarkdown } from "./md.ts";
import { blocks, placeShots } from "./place.ts";

// Every visible string, in Chinese and English (docs/app-spec.md#app-pages in ai-space). Add a key
// to both dictionaries; mark fixed text in index.html with data-i18n="key".
const MESSAGES = {
  en: {
    title: "Article Illustrations",
    language: "Language",
    theme_system: "Theme: system",
    theme_light: "Theme: light",
    theme_dark: "Theme: dark",
    themeNext: "click to change",
    tab_list: "List",
    tab_result: "Pictures",
    tab_convo: "Conversation",
    tabs: "Show",
    views: "View",
    new: "New article",
    list_empty: "No articles yet",
    loading: "Loading…",
    download_all: "Download all",
    download_all_hint: "Save the current pictures and plan.json as one .zip",
    download: "Download",
    delete: "Delete",
    delete_ask: "Delete this article and its pictures?",
    delete_yes: "Delete",
    cancel: "Cancel",
    close: "Close",
    view_article: "In the article",
    view_gallery: "Gallery",
    planning: "The agent is reading the article and planning the pictures",
    drawing: "The agent is drawing: {done} of {total} done",
    working_on: "The agent is working",
    no_plan: "There is no plan yet: the agent did not write one. See the conversation.",
    no_plan_running: "The plan appears here when the agent has written it.",
    plan_bad: "The plan file could not be read: {detail}",
    plan_title: "The plan",
    plan_note: "Remove the pictures you do not want, then let the agent draw the rest. Each picture takes one to two minutes.",
    plan_note_more: "These pictures are planned but not drawn yet.",
    where: "After: “{after}”",
    xiaohei: "小黑: {what}",
    remove: "Remove",
    keep: "Keep",
    draw_these: "Draw these",
    estimate_one: "1 picture, about {m} minutes",
    estimate: "{n} pictures, about {m} minutes",
    none_kept: "Keep at least one picture.",
    pic: "Picture {n}",
    st_planned: "Planned",
    st_drawn: "Drawn",
    st_failed: "Failed",
    st_drawing: "Being drawn…",
    not_drawn: "Not drawn yet",
    retry: "Retry",
    redraw: "Redraw",
    change: "Change this picture",
    change_prefix: "Picture {n}: ",
    versions: "Earlier versions",
    version: "v{k}",
    restore_hint: "Restore this version (the current picture is kept as an earlier version)",
    unmatched: "Pictures whose paragraph was not found in the article",
    counts_drawn: "{done} of {total} drawn",
    no_picture_model: "This Space has no picture model, so nothing can be drawn. The Space's owner sets one in Settings → Models (tag “illustration”) or Settings → Gateway → Pictures.",
    credit: "Style: Ian Xiaohei Illustrations by Ian",
    open_pic: "Open picture {n} large",
    form_title: "Pictures for an article",
    f_article: "The article",
    f_article_ph: "Paste the article here (Markdown or plain text).",
    f_file_pick: "Or choose a .md / .txt file",
    f_count: "How many pictures",
    count_auto: "Auto",
    count_note: "Auto follows the skill: usually 4 to 8, 1 to 3 for a short article, never more than 9.",
    f_mode: "How to start",
    mode_confirm: "Plan first, I will confirm",
    mode_confirm_note: "The agent proposes a shot list; you remove what you do not want, then it draws.",
    mode_direct: "Plan and draw at once",
    mode_direct_note: "No stop in between. Each picture takes one to two minutes and costs model usage.",
    f_submit_confirm: "Plan the pictures",
    f_submit_direct: "Plan and draw",
    f_sending: "Starting…",
    you: "You",
    agent: "Illustrator",
    steps: "{n} steps",
    meta_count: "Pictures: {c}",
    meta_auto: "auto",
    meta_confirm: "plan first",
    meta_direct: "plan and draw",
    working: "Working…",
    stopped: "Stopped. Pictures made before the stop stay.",
    composer_ph: "Ask for a change, for example: picture 2 has too much text",
    composer_wait: "Wait for the agent to finish, or stop it.",
    composer_hint: "Enter to send · Shift+Enter for a new line",
    model: "Model",
    model_default: "Default (the Space's choice)",
    model_unavail: "(not available: {reason})",
    model_gone: "(not available)",
    model_signed_out: "not signed in",
    model_offline: "offline",
    model_switch_note: "Another runtime starts a new session: the agent will not remember this conversation; the plan and pictures stay.",
    tier_basic: "Basic",
    tier_junior: "Junior",
    tier_intermediate: "Intermediate",
    tier_advanced: "Advanced",
    err_model_invalid: "This model cannot be used here. Choose another one, or Default.",
    send: "Send",
    stop: "Stop",
    mark_running: "Working",
    mark_failed: "Not finished",
    just_now: "just now",
    label_draw: "Draw pictures {list}",
    label_redraw: "Redraw picture {n}",
    label_retry: "Retry picture {n}",
    err_bad_request: "The request was malformed.",
    err_article_missing: "Paste the article or choose a file.",
    err_article_too_long: "The article is too long (at most {detail} characters).",
    err_file_type: "Only .md and .txt files can be used: {detail}.",
    err_file_too_large: "The file is too large (at most {detail}).",
    err_count_invalid: "Choose how many pictures.",
    err_mode_invalid: "Choose how to start.",
    err_message_empty: "Write a message first.",
    err_message_too_long: "The message is too long (at most {detail} characters).",
    err_shots_invalid: "Keep at least one picture.",
    err_shot_unknown: "That picture is not in the plan any more.",
    err_version_unknown: "That version no longer exists.",
    err_no_plan: "There is no valid plan. {detail}",
    err_no_pictures: "No picture has been drawn yet.",
    err_not_found: "This article no longer exists.",
    err_busy: "The agent is still working. Wait for it to finish, or stop it.",
    err_space_unavailable: "This app needs ai-space to plan and draw: open it from your Space.",
    err_chat_failed: "The agent could not finish this turn. {detail}",
    err_interrupted: "The run was interrupted before it finished.",
    err_cross_origin: "That request was refused.",
    err_internal: "Something went wrong in the app.",
    err_network: "The app is not answering. Check the connection and try again.",
  },
  zh: {
    title: "文章配图",
    language: "语言",
    theme_system: "主题：跟随系统",
    theme_light: "主题：浅色",
    theme_dark: "主题：深色",
    themeNext: "点击切换",
    tab_list: "列表",
    tab_result: "配图",
    tab_convo: "对话",
    tabs: "显示",
    views: "视图",
    new: "新建",
    list_empty: "还没有文章",
    loading: "加载中…",
    download_all: "全部下载",
    download_all_hint: "把当前的配图和 plan.json 打包成一个 .zip",
    download: "下载",
    delete: "删除",
    delete_ask: "删除这篇文章和它的配图？",
    delete_yes: "删除",
    cancel: "取消",
    close: "关闭",
    view_article: "文中位置",
    view_gallery: "图集",
    planning: "智能体正在读文章、规划配图",
    drawing: "智能体正在画图：已完成 {done} / {total}",
    working_on: "智能体正在处理",
    no_plan: "还没有配图清单：智能体没有写出来，请看对话。",
    no_plan_running: "智能体写好清单后会显示在这里。",
    plan_bad: "配图清单读不出来：{detail}",
    plan_title: "配图清单",
    plan_note: "去掉不想要的图，再让智能体画剩下的。每张图大约要一到两分钟。",
    plan_note_more: "这些图已规划，还没有画。",
    where: "放在：“{after}”之后",
    xiaohei: "小黑：{what}",
    remove: "去掉",
    keep: "保留",
    draw_these: "画这些",
    estimate_one: "1 张图，约 {m} 分钟",
    estimate: "{n} 张图，约 {m} 分钟",
    none_kept: "至少保留一张图。",
    pic: "图 {n}",
    st_planned: "已规划",
    st_drawn: "已画好",
    st_failed: "失败",
    st_drawing: "正在画…",
    not_drawn: "还没画",
    retry: "重试",
    redraw: "重画",
    change: "修改这张图",
    change_prefix: "图 {n}：",
    versions: "之前的版本",
    version: "第 {k} 版",
    restore_hint: "恢复这个版本（当前的图会留作之前的版本）",
    unmatched: "这些图在文章里没找到对应段落",
    counts_drawn: "已画 {done} / {total}",
    no_picture_model: "这个 Space 没有配置画图模型，所以画不了图。请 Space 的主人在 设置 → 模型（标签 “illustration”）或 设置 → 网关 → 图片 里设置一个。",
    credit: "画风：Ian Xiaohei Illustrations（作者 Ian）",
    open_pic: "放大查看图 {n}",
    form_title: "给文章配图",
    f_article: "文章",
    f_article_ph: "把文章贴在这里（Markdown 或纯文本）。",
    f_file_pick: "或选择 .md / .txt 文件",
    f_count: "配几张图",
    count_auto: "自动",
    count_note: "自动按技能的默认：一般 4 到 8 张，短文 1 到 3 张，最多不超过 9 张。",
    f_mode: "怎么开始",
    mode_confirm: "先出清单，我确认后再画",
    mode_confirm_note: "智能体先给出配图清单，你去掉不要的，它再开始画。",
    mode_direct: "规划完直接画",
    mode_direct_note: "中间不停。每张图要一到两分钟，并消耗模型用量。",
    f_submit_confirm: "规划配图",
    f_submit_direct: "规划并画图",
    f_sending: "正在开始…",
    you: "你",
    agent: "配图画师",
    steps: "{n} 个步骤",
    meta_count: "配图：{c}",
    meta_auto: "自动",
    meta_confirm: "先出清单",
    meta_direct: "直接画",
    working: "正在处理…",
    stopped: "已停止。停下之前画好的图会留着。",
    composer_ph: "说说要改什么，例如：图 2 字太多了",
    composer_wait: "等智能体做完，或者先停下它。",
    composer_hint: "Enter 发送 · Shift+Enter 换行",
    model: "模型",
    model_default: "默认（跟随 Space 设置）",
    model_unavail: "（不可用：{reason}）",
    model_gone: "（不可用）",
    model_signed_out: "未登录",
    model_offline: "离线",
    model_switch_note: "换运行时会开一个新会话：智能体不记得之前的对话，清单和配图不受影响。",
    tier_basic: "基础",
    tier_junior: "初级",
    tier_intermediate: "中级",
    tier_advanced: "高级",
    err_model_invalid: "这个模型在这里用不了，请换一个，或选默认。",
    send: "发送",
    stop: "停止",
    mark_running: "处理中",
    mark_failed: "没完成",
    just_now: "刚刚",
    label_draw: "画图 {list}",
    label_redraw: "重画图 {n}",
    label_retry: "重试图 {n}",
    err_bad_request: "请求格式不对。",
    err_article_missing: "请贴上文章，或选择一个文件。",
    err_article_too_long: "文章太长了（最多 {detail} 个字符）。",
    err_file_type: "只能用 .md 或 .txt 文件：{detail}。",
    err_file_too_large: "文件太大了（最多 {detail}）。",
    err_count_invalid: "请选配几张图。",
    err_mode_invalid: "请选怎么开始。",
    err_message_empty: "先写点什么。",
    err_message_too_long: "消息太长了（最多 {detail} 个字符）。",
    err_shots_invalid: "至少保留一张图。",
    err_shot_unknown: "这张图已经不在清单里了。",
    err_version_unknown: "这个版本已经不存在了。",
    err_no_plan: "没有有效的配图清单。{detail}",
    err_no_pictures: "还没有画好的图。",
    err_not_found: "这篇文章已经不存在。",
    err_busy: "智能体还在处理。等它做完，或者先停下它。",
    err_space_unavailable: "这个应用要在 ai-space 里才能规划和画图：请从你的 Space 打开它。",
    err_chat_failed: "智能体这一轮没能完成。{detail}",
    err_interrupted: "这次运行在完成前被中断了。",
    err_cross_origin: "这个请求被拒绝了。",
    err_internal: "应用内部出了点问题。",
    err_network: "应用没有响应，请检查连接后再试。",
  },
} as const;
type Lang = keyof typeof MESSAGES;
type Key = keyof (typeof MESSAGES)["en"];
type Theme = "system" | "light" | "dark";

type Item = {
  id: string; title: string; count: "auto" | "1-3" | "4-6" | "7-9"; mode: "confirm" | "direct";
  status: "running" | "done" | "failed"; sessionId: string | null; createdAt: number; updatedAt: number;
  /** The person's pick (`runtime/tier`), null: default; the runtime the current session is on. */
  model: string | null; sessionRuntime: string | null;
};
type Picture = { file: string; url: string; w: number | null; h: number | null; bytes: number; mtime: number };
type Version = { k: number; file: string; url: string; mtime: number };
type Shot = {
  n: number; after: string; topic: string; meaning: string; structure: string; xiaohei: string; labels: string[];
  file: string; status: "planned" | "drawn" | "failed"; error?: string; picture: Picture | null; versions: Version[];
};
type View = Item & { plan: Shot[] | null; planError: string | null };
type Part = { k: "text" | "step"; v: string };
type Message = {
  id: number; item: string; role: "user" | "agent"; text: string; parts: Part[]; status: "done" | "running" | "failed" | "stopped";
  error: string | null; detail: string | null; runId: string | null; createdAt: number; finishedAt: number | null;
  model: string | null;
};
/** One runtime/tier pair of this machine (GET api/models). */
type ModelOption = { value: string; runtime: string; tier: string; model: string; unavailable?: string };
type Pane = "list" | "result" | "convo";
type ViewName = "article" | "gallery";

const root = document.documentElement;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const save = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts this visit */ }
};
const load = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
// The inline script in index.html already chose both before the first paint.
let lang: Lang = root.lang.startsWith("zh") ? "zh" : "en";
let theme: Theme = (root.dataset.theme as Theme | undefined) ?? "system";
if (new URLSearchParams(location.search).get("lang")) save("illustrate.lang", lang);

const t = (key: Key, vars: Record<string, string | number> = {}) =>
  (MESSAGES[lang][key] as string).replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] !== undefined ? String(vars[k]) : m));
const errText = (code: string | null | undefined, detail?: string | null) => {
  const key = `err_${code ?? "internal"}` as Key;
  const known = key in MESSAGES.en;
  return t(known ? key : "err_internal", { detail: detail ?? "" }).trim();
};

const ICONS: Record<Theme, string> = {
  system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
};

// ---- state ----
const S = {
  items: [] as Item[],
  loaded: false,
  current: null as string | null,
  view: null as View | null,
  article: "" as string,
  messages: [] as Message[],
  pane: "result" as Pane,
  show: ((new URLSearchParams(location.search).get("view") ?? load("illustrate.view")) === "gallery" ? "gallery" : "article") as ViewName,
  confirming: false,
  formError: "",
  formErrorDetail: "",
  composerError: "",
  composerErrorDetail: "",
  /** An error from a button in the result region (Draw these, Retry, Restore). */
  actionError: "",
  actionErrorDetail: "",
  notice: "",
  sending: false,
  /** The picture open in the viewer. */
  open: null as number | null,
};
/** Shots the person removed from the plan before "Draw these", per item. */
const removed = new Map<string, Set<number>>();
let pendingNotice = "";
let deleting: string | null = null;
const openSteps = new Set<number>();
/** The text of each item's article, from its first message. */
const articleOf = () => S.messages.find((m) => m.role === "user")?.text ?? "";

const coarse = () => matchMedia("(pointer: coarse)").matches;
const runningMessage = () => [...S.messages].reverse().find((m) => m.role === "agent" && m.status === "running") ?? null;
const isRunning = () => !!runningMessage() || S.view?.status === "running";
const clock = (since: number) => {
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
let ticker: ReturnType<typeof setInterval> | null = null;
function tick() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-since]")) el.textContent = clock(Number(el.dataset.since));
}
function setTicker(on: boolean) {
  if (on && !ticker) ticker = setInterval(tick, 1000);
  else if (!on && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}
/** About 1.7 minutes a picture (src/prompt.ts minutesFor). */
const minutesFor = (n: number) => Math.max(1, Math.round(n * 1.7));

class ApiError extends Error {
  constructor(readonly code: string, readonly detail?: string) {
    super(code);
  }
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("network");
  }
  const body = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string; detail?: string } & T) | null;
  if (!res.ok || !body || body.ok === false) throw new ApiError(body?.error ?? "internal", body?.detail);
  return body;
}
const postJson = <T>(path: string, data: unknown) => api<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

const itemOf = (id: string | null) => S.items.find((d) => d.id === id) ?? null;

function relTime(ms: number): string {
  const diff = (ms - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return t("just_now");
  const rtf = new Intl.RelativeTimeFormat(lang === "zh" ? "zh-CN" : "en", { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(ms).toLocaleDateString(lang === "zh" ? "zh-CN" : "en");
}


// ---- model choices (as web-slides): Default, then this machine's runtime/tier pairs ----
const M = { options: [] as ModelOption[], defaultRuntime: null as string | null, at: 0 };
/** The composer's pick per item until it goes out with a message (then the item's own `model`). */
const picks = new Map<string, string>();
let formModel = load("illustrate.model") ?? "";
const TIERS = ["basic", "junior", "intermediate", "advanced"];
const tierName = (tier: string) => (TIERS.includes(tier) ? t(`tier_${tier}` as Key) : tier);
const runtimeName = (r: string) => r.charAt(0).toUpperCase() + r.slice(1);
const spaced = (x: string) => (lang === "zh" ? x : ` ${x}`);
const offered = (v: string) => M.options.some((o) => o.value === v && !o.unavailable);
const reasonText = (r: string) => (r === "signed-out" ? t("model_signed_out") : r === "offline" ? t("model_offline") : r);
function modelOptionsHtml(selected: string): string {
  const opt = (value: string, text: string, disabled = false) => `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}${disabled ? " disabled" : ""}>${escapeHtml(text)}</option>`;
  let html = opt("", t("model_default"));
  const groups = new Map<string, ModelOption[]>();
  for (const o of M.options) groups.set(o.runtime, [...(groups.get(o.runtime) ?? []), o]);
  for (const [rt, list] of groups) {
    html += `<optgroup label="${escapeHtml(runtimeName(rt))}">${list.map((o) => opt(o.value, `${runtimeName(rt)} · ${tierName(o.tier)}${o.model ? ` · ${o.model}` : ""}${o.unavailable ? spaced(t("model_unavail", { reason: reasonText(o.unavailable) })) : ""}`, !!o.unavailable)).join("")}</optgroup>`;
  }
  if (selected && !M.options.some((o) => o.value === selected)) {
    const at = selected.indexOf("/");
    html += opt(selected, `${runtimeName(selected.slice(0, at))} · ${tierName(selected.slice(at + 1))}${M.options.length ? spaced(t("model_gone")) : ""}`);
  }
  return html;
}
/** Options rewritten only when they change, so an open picker is left alone. */
function paintSelect(sel: HTMLSelectElement, value: string, disabled: boolean) {
  const html = modelOptionsHtml(value);
  if (sel.dataset.sig !== html) {
    sel.innerHTML = html;
    sel.dataset.sig = html;
  }
  if (sel.value !== value) sel.value = value;
  sel.disabled = disabled;
  sel.setAttribute("aria-label", t("model"));
  sel.title = t("model");
}
const formPick = () => (formModel && offered(formModel) ? formModel : "");
const chipPick = (d: Item) => picks.get(d.id) ?? d.model ?? "";
/** The pick a turn from this item goes out with ("" = the Space's default). */
const turnModel = () => (S.current ? $<HTMLSelectElement>("#c-model").value : "");
let modelsLoading: Promise<void> | null = null;
function loadModels(): Promise<void> {
  if (modelsLoading) return modelsLoading;
  modelsLoading = (async () => {
    try {
      const r = await api<{ options?: ModelOption[]; defaultRuntime?: string | null }>("api/models");
      M.options = r.options ?? [];
      M.defaultRuntime = r.defaultRuntime ?? null;
    } catch {
      // the choices stay as they were; Default always works
    }
    M.at = Date.now();
    paintResult();
    paintConvo();
  })().finally(() => (modelsLoading = null));
  return modelsLoading;
}

// ---- painting ----
function paintChrome() {
  root.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t("title");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n as Key);
  const langs = $("#langs");
  langs.setAttribute("aria-label", t("language"));
  for (const b of langs.querySelectorAll<HTMLElement>("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  const button = $<HTMLButtonElement>("#theme");
  button.title = `${t(`theme_${theme}`)} (${t("themeNext")})`;
  button.setAttribute("aria-label", button.title);
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[theme]}</svg>`;
  $("#tabs").setAttribute("aria-label", t("tabs"));
  $("#views").setAttribute("aria-label", t("views"));
  $<HTMLTextAreaElement>("#f-article").placeholder = t("f_article_ph");
  $<HTMLTextAreaElement>("#c-text").placeholder = t("composer_ph");
  $<HTMLTextAreaElement>("#c-text").setAttribute("aria-label", t("composer_ph"));
  $("#download").title = t("download_all_hint");
  paintSubmit();
}

function paintSubmit() {
  const submit = $<HTMLButtonElement>("#f-submit");
  const mode = document.querySelector<HTMLInputElement>('#form input[name="mode"]:checked')?.value ?? "confirm";
  submit.disabled = S.sending;
  submit.textContent = S.sending ? t("f_sending") : mode === "direct" ? t("f_submit_direct") : t("f_submit_confirm");
  for (const l of document.querySelectorAll<HTMLElement>("#form .choice")) l.classList.toggle("checked", !!l.querySelector<HTMLInputElement>("input")?.checked);
}

function paintFormErrors() {
  const onArticle = ["article_missing", "article_too_long", "file_type", "file_too_large"].includes(S.formError);
  const text = S.formError ? errText(S.formError, S.formErrorDetail) : "";
  const el = $("#e-article");
  el.hidden = !onArticle;
  el.textContent = onArticle ? text : "";
  const ta = $("#f-article");
  if (onArticle) ta.setAttribute("aria-invalid", "true");
  else ta.removeAttribute("aria-invalid");
  const onModel = S.formError === "model_invalid";
  const em = $("#e-model");
  em.hidden = !onModel;
  em.textContent = onModel ? text : "";
  if (onModel) $("#f-model").setAttribute("aria-invalid", "true");
  else $("#f-model").removeAttribute("aria-invalid");
  const general = $("#form-error");
  general.hidden = !text || onArticle || onModel;
  general.textContent = text && !onArticle && !onModel ? text : "";
  const notice = $("#form-notice");
  notice.hidden = !S.notice;
  notice.textContent = S.notice ? errText(S.notice) : "";
}

function clearFormError() {
  if (!S.formError && !S.notice) return;
  S.formError = "";
  S.formErrorDetail = "";
  S.notice = "";
  paintFormErrors();
}

function paintList() {
  const ul = $("#items");
  ul.innerHTML = S.items
    .map((d) => {
      const label = d.status === "running" ? t("mark_running") : d.status === "failed" ? t("mark_failed") : "";
      const mark = label ? `<span class="mark ${d.status}" title="${escapeHtml(label)}"><span class="vh">${escapeHtml(label)}</span></span>` : "";
      return `<li><a href="#/i/${d.id}" data-id="${d.id}" aria-current="${d.id === S.current}"><span class="t">${escapeHtml(d.title || "…")}</span><span class="when">${escapeHtml(relTime(d.createdAt))}</span>${mark}</a></li>`;
    })
    .join("");
  const empty = $("#list-empty");
  empty.hidden = S.items.length > 0;
  empty.textContent = S.loaded ? t("list_empty") : t("loading");
}

function paintPanes() {
  const main = $("#main");
  const item = itemOf(S.current);
  main.classList.toggle("no-item", !item);
  if (!item && S.pane === "convo") S.pane = "result";
  main.dataset.pane = S.pane;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#tabs [data-pane]")) {
    b.setAttribute("aria-selected", String(b.dataset.pane === S.pane));
    b.disabled = b.dataset.pane === "convo" && !item;
  }
}

const statusText = (s: Shot, running: boolean) =>
  s.status === "failed" ? t("st_failed") : s.picture || s.status === "drawn" ? t("st_drawn") : running && runningKind() === "draw" ? t("st_drawing") : t("st_planned");
/** What the running turn does: planning (no plan yet) or drawing. */
const runningKind = (): "plan" | "draw" => (S.view?.plan?.length ? "draw" : "plan");

/** A shot's picture as a button that opens the viewer, or its placeholder. */
function pictureHtml(s: Shot, running: boolean): string {
  if (s.picture) {
    const ratio = s.picture.w && s.picture.h ? ` style="aspect-ratio:${s.picture.w} / ${s.picture.h}"` : "";
    return `<button type="button" class="pic-open" data-open="${s.n}" aria-label="${escapeHtml(t("open_pic", { n: s.n }))}"${ratio}><img src="${escapeHtml(s.picture.url)}" alt="${escapeHtml(s.topic)}" loading="lazy"${s.picture.w && s.picture.h ? ` width="${s.picture.w}" height="${s.picture.h}"` : ""} /></button>`;
  }
  const drawing = running && s.status === "planned";
  return `<button type="button" class="placeholder${drawing ? " drawing" : ""}" data-open="${s.n}" aria-label="${escapeHtml(t("open_pic", { n: s.n }))}"><b>${escapeHtml(t("pic", { n: s.n }))} · ${escapeHtml(s.topic)}</b><span>${escapeHtml(s.status === "failed" ? t("st_failed") : drawing ? t("st_drawing") : t("not_drawn"))}</span></button>`;
}

function errorLine(s: Shot, running: boolean): string {
  if (s.status !== "failed") return "";
  return `<p class="shot-error">${escapeHtml(s.error ?? t("st_failed"))} <button type="button" class="linkish" data-retry="${s.n}"${running ? " disabled" : ""}>${escapeHtml(t("retry"))}</button></p>`;
}

function figureHtml(s: Shot, running: boolean): string {
  return `<figure class="pic">${pictureHtml(s, running)}<figcaption><span>${escapeHtml(t("pic", { n: s.n }))} · ${escapeHtml(s.topic)}</span><span>${escapeHtml(statusText(s, running))}</span></figcaption>${errorLine(s, running)}</figure>`;
}

/** The shot list to confirm: the planned shots, each with Remove / Keep; one filled button. */
function planHtml(v: View, running: boolean): string {
  const planned = (v.plan ?? []).filter((s) => s.status === "planned");
  if (!planned.length || running) return "";
  const gone = removed.get(v.id) ?? new Set<number>();
  const kept = planned.filter((s) => !gone.has(s.n));
  const fresh = (v.plan ?? []).every((s) => s.status === "planned" && !s.picture);
  const rows = planned
    .map((s) => {
      const off = gone.has(s.n);
      const lines = [
        s.meaning ? `<span class="what">${escapeHtml(s.meaning)}</span>` : "",
        s.xiaohei ? `<span class="what">${escapeHtml(t("xiaohei", { what: s.xiaohei }))}</span>` : "",
        s.after ? `<span class="where">${escapeHtml(t("where", { after: s.after }))}</span>` : "",
        s.labels.length ? `<span class="where">${escapeHtml(s.labels.join(" / "))}</span>` : "",
      ].join("");
      return `<li class="shot${off ? " removed" : ""}"><span class="num">${s.n}</span><div class="body"><span class="topic">${escapeHtml(s.topic)}</span>${lines}</div><button type="button" class="btn" data-toggle="${s.n}" aria-pressed="${off}">${escapeHtml(off ? t("keep") : t("remove"))}</button></li>`;
    })
    .join("");
  const est = kept.length === 1 ? t("estimate_one", { m: minutesFor(1) }) : t("estimate", { n: kept.length, m: minutesFor(kept.length) });
  const err = S.actionError ? `<p class="field-error" role="alert">${escapeHtml(errText(S.actionError, S.actionErrorDetail))}</p>` : "";
  return `<section class="plan"><h3>${escapeHtml(t("plan_title"))}</h3><p class="muted small">${escapeHtml(fresh ? t("plan_note") : t("plan_note_more"))}</p><ol class="shots">${rows}</ol><div class="plan-actions">${err}<span class="muted small">${escapeHtml(kept.length ? est : t("none_kept"))}</span><button type="button" class="btn primary" id="draw"${kept.length ? "" : " disabled"}>${escapeHtml(t("draw_these"))}</button></div></section>`;
}

/** No picture model on this Space: a shot failed with the script's "no picture model" error. */
function noModel(v: View): boolean {
  if ((v.plan ?? []).some((s) => s.status === "failed" && /no picture model/i.test(s.error ?? ""))) return true;
  const last = [...S.messages].reverse().find((m) => m.role === "agent" && m.status !== "running");
  return !!last && /no picture model/i.test(`${last.text} ${last.detail ?? ""}`);
}

function articleHtml(v: View, running: boolean): string {
  const bs = blocks(S.article);
  const shots = v.plan ?? [];
  const at = placeShots(bs, shots);
  const byBlock = new Map<number, Shot[]>();
  for (const s of shots) {
    const i = at.get(s.n) ?? -1;
    byBlock.set(i, [...(byBlock.get(i) ?? []), s]);
  }
  let html = "";
  bs.forEach((b, i) => {
    html += renderMarkdown(b);
    for (const s of byBlock.get(i) ?? []) html += figureHtml(s, running);
  });
  const lost = byBlock.get(-1) ?? [];
  if (lost.length) html += `<p class="unmatched muted">${escapeHtml(t("unmatched"))}</p>${lost.map((s) => figureHtml(s, running)).join("")}`;
  return `<article class="doc">${html}</article>`;
}

function galleryHtml(v: View, running: boolean): string {
  const shots = v.plan ?? [];
  if (!shots.length) return "";
  return `<div class="grid">${shots
    .map((s) => `<div class="card">${pictureHtml(s, running)}<div class="cap"><span class="n">${s.n}</span><span class="t" title="${escapeHtml(s.topic)}">${escapeHtml(s.topic)}</span><span class="s">${escapeHtml(statusText(s, running))}</span></div>${errorLine(s, running)}</div>`)
    .join("")}</div>`;
}

let lastBody = "";
function paintResult() {
  const item = itemOf(S.current);
  const form = $("#form");
  const toolbar = $("#toolbar");
  const subbar = $("#subbar");
  const stage = $("#stage");
  if (!item) {
    form.hidden = false;
    toolbar.hidden = true;
    subbar.hidden = true;
    stage.hidden = true;
    lastBody = "";
    setTicker(false);
    paintFormErrors();
    paintSubmit();
    paintSelect($<HTMLSelectElement>("#f-model"), formPick(), S.sending);
    return;
  }
  form.hidden = true;
  toolbar.hidden = false;
  subbar.hidden = false;
  stage.hidden = false;
  $("#item-title").textContent = item.title;
  $("#item-title").title = item.title;
  const v = S.view && S.view.id === item.id ? S.view : null;
  const shots = v?.plan ?? [];
  const drawn = shots.filter((s) => s.picture).length;
  const download = $<HTMLAnchorElement>("#download");
  download.setAttribute("aria-disabled", String(!drawn));
  download.href = drawn ? `api/items/${item.id}/download` : "#";
  $("#actions").hidden = S.confirming;
  $("#confirm").hidden = !S.confirming;
  for (const b of document.querySelectorAll<HTMLElement>("#views [data-view]")) b.setAttribute("aria-selected", String(b.dataset.view === S.show));
  $("#sub-status").textContent = shots.length ? t("counts_drawn", { done: drawn, total: shots.length }) : "";
  const run = runningMessage();
  const running = isRunning();
  const since = run?.createdAt ?? item.updatedAt;
  const strip = $("#stage-strip");
  if (running) {
    const parts = run?.parts ?? [];
    const last = parts.length ? parts[parts.length - 1]!.v.replace(/\s+/g, " ").trim() : "";
    const lead = !v ? t("working_on") : !shots.length ? t("planning") : t("drawing", { done: drawn, total: shots.length });
    strip.hidden = false;
    strip.innerHTML = `${escapeHtml(lead)} · <span class="clock" data-since="${since}">${clock(since)}</span>${last ? ` · <span class="muted">${escapeHtml(last)}</span>` : ""}`;
  } else {
    strip.hidden = true;
    strip.innerHTML = "";
  }
  let body = "";
  if (!v) body = `<p class="muted line">${escapeHtml(t("loading"))}</p>`;
  else {
    if (noModel(v)) body += `<p class="notice small">${escapeHtml(t("no_picture_model"))}</p>`;
    if (v.planError && !running) body += `<p class="notice small muted">${escapeHtml(t("plan_bad", { detail: v.planError }))}</p>`;
    body += planHtml(v, running);
    if (S.show === "article") body += articleHtml(v, running);
    else body += galleryHtml(v, running) || `<p class="muted line">${escapeHtml(running ? t("no_plan_running") : t("no_plan"))}</p>`;
    if (S.show === "article" && !shots.length && !running && item.status === "failed") body = `<p class="muted line">${escapeHtml(t("no_plan"))}</p>${body}`;
    body += `<p class="credit"><a href="https://github.com/helloianneo/ian-xiaohei-illustrations" target="_blank" rel="noopener noreferrer">${escapeHtml(t("credit"))}</a></p>`;
  }
  // Rewritten only when it changes, so the scroll position and loaded pictures stay.
  if (body !== lastBody) {
    const el = $("#stage-body");
    const top = el.scrollTop;
    el.innerHTML = body;
    el.scrollTop = top;
    lastBody = body;
  }
  setTicker(running);
  paintViewer();
}

function paintViewer() {
  const box = $("#viewer");
  const s = S.open !== null ? S.view?.plan?.find((x) => x.n === S.open) ?? null : null;
  if (!s || !S.view) {
    if (!box.hidden) box.hidden = true;
    return;
  }
  const running = isRunning();
  box.hidden = false;
  $("#v-title").textContent = `${t("pic", { n: s.n })} · ${s.topic}`;
  const img = $("#v-img");
  const want = s.picture ? `<img src="${escapeHtml(s.picture.url)}" alt="${escapeHtml(s.topic)}" />` : `<div class="placeholder"><b>${escapeHtml(s.topic)}</b><span>${escapeHtml(statusText(s, running))}</span></div>`;
  if (img.dataset.sig !== want) {
    img.innerHTML = want;
    img.dataset.sig = want;
  }
  const meta = [statusText(s, running), s.picture?.w && s.picture.h ? `${s.picture.w} × ${s.picture.h}` : "", s.meaning].filter(Boolean).join(" · ");
  $("#v-meta").textContent = meta;
  const err = $("#v-error");
  const line = S.actionError ? errText(S.actionError, S.actionErrorDetail) : s.status === "failed" ? s.error ?? "" : "";
  err.hidden = !line;
  err.textContent = line;
  const dl = $<HTMLAnchorElement>("#v-download");
  dl.setAttribute("aria-disabled", String(!s.picture));
  dl.href = s.picture ? s.picture.url : "#";
  dl.download = s.picture ? s.picture.file.split("/").pop()! : "";
  const redraw = $<HTMLButtonElement>("#v-redraw");
  redraw.disabled = running;
  redraw.textContent = s.status === "failed" ? t("retry") : s.picture ? t("redraw") : t("draw_these");
  $<HTMLButtonElement>("#v-change").disabled = running || !s.picture;
  const vers = $("#v-versions");
  vers.innerHTML = s.versions.length
    ? `<span class="lbl">${escapeHtml(t("versions"))}</span>${s.versions
        .map((x) => `<button type="button" class="ver" data-restore="${x.k}" title="${escapeHtml(t("restore_hint"))}"${running ? " disabled" : ""}><img src="${escapeHtml(x.url)}" alt="" loading="lazy" /><span>${escapeHtml(t("version", { k: x.k }))}</span></button>`)
        .join("")}`
    : "";
}

function metaLine(item: Item): string {
  const c = item.count === "auto" ? t("meta_auto") : item.count;
  return [t("meta_count", { c }), item.mode === "confirm" ? t("meta_confirm") : t("meta_direct")].join(" · ");
}

function messageHtml(m: Message, item: Item, first: boolean): string {
  if (m.role === "user") {
    return `<div class="msg user"><div class="who">${escapeHtml(t("you"))}</div><div class="body${first ? " article" : ""}">${escapeHtml(m.text)}</div>${first ? `<div class="meta">${escapeHtml(metaLine(item))}</div>` : ""}</div>`;
  }
  const running = m.status === "running";
  let body = "";
  if (running) {
    body = m.parts.map((p) => (p.k === "text" ? `<div class="md">${renderMarkdown(p.v)}</div>` : `<div class="step">${escapeHtml(p.v)}</div>`)).join("");
    if (!m.parts.length || m.parts[m.parts.length - 1]!.k === "text") body += `<div class="step">${escapeHtml(t("working"))}</div>`;
  } else {
    const steps = m.parts.filter((p) => p.k === "step");
    const texts = m.parts.filter((p) => p.k === "text");
    const last = texts[texts.length - 1];
    if (steps.length || texts.length > 1) {
      const inner = m.parts.filter((p) => p !== last).map((p) => (p.k === "text" ? `<div class="md">${renderMarkdown(p.v)}</div>` : `<div class="step">${escapeHtml(p.v)}</div>`)).join("");
      body += `<details data-id="${m.id}"${openSteps.has(m.id) ? " open" : ""}><summary>${escapeHtml(t("steps", { n: steps.length }))}</summary>${inner}</details>`;
    }
    if (last) body += `<div class="md">${renderMarkdown(last.v)}</div>`;
    if (m.status === "stopped") body += `<div class="note">${escapeHtml(t("stopped"))}</div>`;
    if (m.status === "failed") body += `<div class="note">${escapeHtml(errText(m.error, m.detail))}</div>`;
  }
  const at = m.model ? m.model.indexOf("/") : -1;
  const on = m.model && at > 0 ? ` · ${runtimeName(m.model.slice(0, at))} · ${tierName(m.model.slice(at + 1))}` : "";
  return `<div class="msg agent"><div class="who">${escapeHtml(t("agent") + on)}</div>${body}</div>`;
}

function paintConvo() {
  const item = itemOf(S.current);
  if (!item) return;
  const box = $("#messages");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = S.messages.map((m, i) => messageHtml(m, item, i === 0)).join("");
  if (atBottom) box.scrollTop = box.scrollHeight;
  const running = S.messages.some((m) => m.status === "running");
  $("#c-stop").hidden = !running;
  const send = $<HTMLButtonElement>("#c-send");
  send.disabled = running || S.sending;
  // One filled button per screen: while the plan waits for "Draw these", Send is outlined.
  send.classList.toggle("primary", !document.querySelector("#draw"));
  const err = $("#c-error");
  const errLine = S.composerError ? errText(S.composerError, S.composerErrorDetail) : "";
  err.hidden = !errLine;
  err.textContent = errLine;
  const hint = $("#c-hint");
  const hintLine = errLine ? "" : running ? t("composer_wait") : coarse() ? "" : t("composer_hint");
  hint.hidden = !hintLine;
  hint.textContent = hintLine;
  const value = chipPick(item);
  paintSelect($<HTMLSelectElement>("#c-model"), value, running || S.sending);
  // A runtime other than the session's: the next turn starts a new session.
  const rt = value ? value.slice(0, value.indexOf("/")) : M.defaultRuntime;
  const note = $("#c-model-note");
  note.hidden = !(item.sessionId && item.sessionRuntime && rt && rt !== item.sessionRuntime);
  note.textContent = note.hidden ? "" : t("model_switch_note");
}

function paint() {
  paintChrome();
  paintList();
  paintPanes();
  paintResult();
  paintConvo();
}
function repaint() {
  paintList();
  paintPanes();
  paintResult();
  paintConvo();
}

// ---- data ----
async function loadItems() {
  try {
    const r = await api<{ items: Item[] }>("api/items");
    S.items = r.items;
  } catch {
    // the list stays as it was
  }
  S.loaded = true;
}

function leaveGone() {
  pendingNotice = "not_found";
  location.hash = "#/";
}

function setView(v: View) {
  const { plan: _p, planError: _e, ...row } = v;
  upsertItem(row as Item);
  if (v.id === S.current) S.view = v;
}

async function openItem(id: string | null) {
  if (id !== S.current) {
    S.open = null;
    S.view = null;
    lastBody = "";
  }
  S.current = id;
  S.confirming = false;
  S.composerError = "";
  S.actionError = "";
  S.messages = [];
  S.article = "";
  S.notice = pendingNotice;
  pendingNotice = "";
  if (id && itemOf(id)) paint();
  if (id) {
    try {
      const r = await api<{ item: View; messages: Message[] }>(`api/items/${id}`);
      if (S.current !== id) return;
      S.messages = r.messages;
      S.article = articleOf();
      setView(r.item);
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found" && S.current === id) {
        S.items = S.items.filter((d) => d.id !== id);
        leaveGone();
        return;
      }
    }
  }
  paint();
  const box = $("#messages");
  box.scrollTop = box.scrollHeight;
  if (id && S.current === id) showViewer(pictureInHash());
}

let refreshing: Promise<void> | null = null;
function refresh(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    await loadItems();
    const id = S.current;
    if (id) {
      try {
        const r = await api<{ item: View; messages: Message[] }>(`api/items/${id}`);
        if (S.current === id) {
          S.messages = r.messages;
          S.article = articleOf();
          setView(r.item);
        }
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_found" && S.current === id) leaveGone();
      }
    }
    repaint();
  })().finally(() => (refreshing = null));
  return refreshing;
}

function upsertItem(d: Item) {
  const i = S.items.findIndex((x) => x.id === d.id);
  if (i >= 0) S.items[i] = d;
  else S.items.unshift(d);
  S.items.sort((a, b) => b.createdAt - a.createdAt);
}

function upsertMessage(m: Message) {
  if (m.item !== S.current) return;
  const i = S.messages.findIndex((x) => x.id === m.id);
  if (i >= 0) S.messages[i] = m;
  else S.messages.push(m);
}

/** #/i/<id> opens an item; #/i/<id>/p/<n> also opens picture n large (Back closes it). */
const HASH = /^#\/i\/([a-z0-9]{12})(?:\/p\/(\d{1,2}))?$/;
const pictureInHash = () => {
  const m = HASH.exec(location.hash);
  return m?.[2] ? Number(m[2]) : null;
};
function route() {
  const m = HASH.exec(location.hash);
  const id = m ? m[1]! : null;
  if (id !== S.current || !id) void openItem(id);
  else showViewer(pictureInHash());
}

let live: EventSource | null = null;
let liveRetry: ReturnType<typeof setTimeout> | null = null;
function openLive() {
  live = new EventSource("api/live");
  live.onerror = () => {
    if (!live || live.readyState !== EventSource.CLOSED || liveRetry) return;
    live.close();
    liveRetry = setTimeout(() => {
      liveRetry = null;
      openLive();
    }, 3000);
  };
  live.onmessage = (e) => {
    let ev: { type: string; item?: View; message?: Message; id?: string };
    try {
      ev = JSON.parse(e.data);
    } catch {
      return;
    }
    if (ev.type === "item" && ev.item) setView(ev.item);
    else if (ev.type === "message" && ev.message) upsertMessage(ev.message);
    else if (ev.type === "gone" && ev.id) {
      S.items = S.items.filter((d) => d.id !== ev.id);
      if (S.current === ev.id) {
        if (deleting === ev.id) location.hash = "#/";
        else leaveGone();
      }
    }
    repaint();
  };
  live.onopen = () => void refresh();
}

const busy = () => S.items.some((d) => d.status === "running") || S.messages.some((m) => m.status === "running");
setInterval(() => {
  if (busy()) void refresh();
}, 10_000);
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
const wake = () => {
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    void refresh();
  }, 250);
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") wake();
});
window.addEventListener("online", wake);
window.addEventListener("focus", wake);

// ---- actions ----
/** A button's turn (Draw these, Redraw, Retry): its message joins the conversation. */
async function action(path: string, data: unknown) {
  const id = S.current;
  if (!id) return;
  S.actionError = "";
  try {
    const model = turnModel();
    const r = await postJson<{ message: Message }>(path, { ...(data as object), model });
    upsertMessage(r.message);
    picks.delete(id);
    const d = itemOf(id);
    if (d) d.model = model || null;
    // The person's message arrives through the event stream; catch up in case it was missed.
    void refresh();
  } catch (err) {
    S.actionError = err instanceof ApiError ? err.code : "internal";
    S.actionErrorDetail = err instanceof ApiError ? err.detail ?? "" : "";
  }
  repaint();
}

function showViewer(n: number | null) {
  if (n === S.open) return;
  const was = S.open;
  S.open = n;
  S.actionError = "";
  paintViewer();
  if (n !== null) $<HTMLButtonElement>("#v-close").focus();
  // Back to the picture that opened it, unless the focus already went elsewhere (the composer).
  else if (was !== null && (document.activeElement === document.body || $("#viewer").contains(document.activeElement))) document.querySelector<HTMLElement>(`#stage-body [data-open="${was}"]`)?.focus();
}
function openViewer(n: number) {
  if (S.current) location.hash = `#/i/${S.current}/p/${n}`;
}
function closeViewer() {
  if (S.open === null) return;
  if (S.current && pictureInHash() !== null) location.hash = `#/i/${S.current}`;
  else showViewer(null);
}

$("#stage-body").addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  const open = el.closest<HTMLElement>("[data-open]");
  if (open) return openViewer(Number(open.dataset.open));
  const toggle = el.closest<HTMLElement>("[data-toggle]");
  if (toggle && S.current) {
    const n = Number(toggle.dataset.toggle);
    const set = removed.get(S.current) ?? new Set<number>();
    if (set.has(n)) set.delete(n);
    else set.add(n);
    removed.set(S.current, set);
    S.actionError = "";
    paintResult();
    paintConvo();
    document.querySelector<HTMLElement>(`#stage-body [data-toggle="${n}"]`)?.focus();
    return;
  }
  const retry = el.closest<HTMLElement>("[data-retry]");
  if (retry && S.current) {
    const n = Number(retry.dataset.retry);
    return void action(`api/items/${S.current}/shots/${n}/retry`, { label: t("label_retry", { n }) });
  }
  if (el.closest("#draw") && S.current && S.view?.plan) {
    const gone = removed.get(S.current) ?? new Set<number>();
    const keep = S.view.plan.filter((s) => s.status === "planned" && !gone.has(s.n)).map((s) => s.n);
    if (!keep.length) return;
    void action(`api/items/${S.current}/draw`, { shots: keep, label: t("label_draw", { list: keep.join(", ") }) });
  }
});

$("#v-close").addEventListener("click", closeViewer);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && S.open !== null) {
    e.preventDefault();
    closeViewer();
  }
});
$("#v-redraw").addEventListener("click", () => {
  const s = S.view?.plan?.find((x) => x.n === S.open);
  if (!s || !S.current) return;
  const path = s.status === "failed" ? "retry" : s.picture ? "redraw" : null;
  const n = s.n;
  closeViewer();
  if (path) void action(`api/items/${S.current}/shots/${n}/${path}`, { label: t(path === "retry" ? "label_retry" : "label_redraw", { n }) });
  else void action(`api/items/${S.current}/draw`, { shots: [n], label: t("label_draw", { list: String(n) }) });
});
$("#v-change").addEventListener("click", () => {
  const n = S.open;
  if (n === null) return;
  closeViewer();
  const box = $<HTMLTextAreaElement>("#c-text");
  const prefix = t("change_prefix", { n });
  if (!box.value.startsWith(prefix)) box.value = prefix + box.value.replace(/^(Picture \d+: |图 \d+：)/, "");
  S.pane = "convo";
  paintPanes();
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
});
$("#v-versions").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-restore]");
  if (!b || !S.current || S.open === null) return;
  b.disabled = true;
  try {
    const r = await postJson<{ item: View }>(`api/items/${S.current}/shots/${S.open}/restore`, { version: Number(b.dataset.restore) });
    setView(r.item);
    S.actionError = "";
  } catch (err) {
    S.actionError = err instanceof ApiError ? err.code : "internal";
    S.actionErrorDetail = err instanceof ApiError ? err.detail ?? "" : "";
  }
  repaint();
});

// In the system bar the panel's language and theme hold, and change while the page is open.
addEventListener("space-bar", (e) => {
  const panel = (e as CustomEvent<{ lang: Lang; theme: Theme }>).detail;
  lang = panel.lang;
  theme = panel.theme;
  lastBody = "";
  paint();
});
$("#langs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-lang]");
  if (!b) return;
  lang = b.dataset.lang as Lang;
  save("illustrate.lang", lang);
  lastBody = "";
  paint();
});
$("#theme").addEventListener("click", () => {
  theme = ({ system: "light", light: "dark", dark: "system" } as const)[theme];
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  save("illustrate.theme", theme);
  paintChrome();
});
$("#tabs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-pane]");
  if (!b || b.disabled) return;
  S.pane = b.dataset.pane as Pane;
  paintPanes();
});
$("#views").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-view]");
  if (!b) return;
  S.show = b.dataset.view as ViewName;
  save("illustrate.view", S.show);
  paintResult();
});
$("#new").addEventListener("click", () => {
  S.pane = "result";
  if (location.hash === "#/" || !location.hash) void openItem(null);
  else location.hash = "#/";
});
$("#items").addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("a[data-id]")) S.pane = "result";
});
$("#f-file").addEventListener("change", () => {
  const f = $<HTMLInputElement>("#f-file").files?.[0];
  $("#f-file-name").textContent = f ? f.name : "";
  clearFormError();
});
for (const type of ["input", "change"]) {
  $("#form").addEventListener(type, () => {
    clearFormError();
    paintSubmit();
  });
}
$("#messages").addEventListener("toggle", (e) => {
  const d = e.target as HTMLDetailsElement;
  const id = Number(d.dataset.id);
  if (d.open) openSteps.add(id);
  else openSteps.delete(id);
}, true);

$<HTMLFormElement>("#form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (S.sending) return;
  const form = e.target as HTMLFormElement;
  const fd = new FormData(form);
  S.notice = "";
  const hasFile = !!$<HTMLInputElement>("#f-file").files?.length;
  if (!String(fd.get("article") ?? "").trim() && !hasFile) {
    S.formError = "article_missing";
    paintResult();
    $("#f-article").focus();
    return;
  }
  if (!hasFile) fd.delete("file");
  S.formError = "";
  S.sending = true;
  paintResult();
  try {
    const r = await api<{ item: View }>("api/items", { method: "POST", body: fd });
    formModel = String(fd.get("model") ?? "");
    save("illustrate.model", formModel);
    setView(r.item);
    form.reset();
    $("#f-file-name").textContent = "";
    S.sending = false;
    location.hash = `#/i/${r.item.id}`;
  } catch (err) {
    S.sending = false;
    S.formError = err instanceof ApiError ? err.code : "internal";
    S.formErrorDetail = err instanceof ApiError ? err.detail ?? "" : "";
    paintResult();
  }
});

$<HTMLFormElement>("#composer").addEventListener("submit", async (e) => {
  e.preventDefault();
  const box = $<HTMLTextAreaElement>("#c-text");
  const text = box.value.trim();
  if (!S.current || S.sending) return;
  if (!text) {
    S.composerError = "message_empty";
    paintConvo();
    return;
  }
  const id = S.current;
  S.sending = true;
  S.composerError = "";
  paintConvo();
  try {
    const model = turnModel();
    const r = await postJson<{ message: Message }>(`api/items/${id}/messages`, { text, model });
    upsertMessage(r.message);
    picks.delete(id);
    const d = itemOf(id);
    if (d) d.model = model || null;
    box.value = "";
    void refresh();
  } catch (err) {
    S.composerError = err instanceof ApiError ? err.code : "internal";
    S.composerErrorDetail = err instanceof ApiError ? err.detail ?? "" : "";
  }
  S.sending = false;
  paintConvo();
});
// Enter sends, Shift+Enter is a new line, Cmd/Ctrl+Enter always sends. Never mid-IME.
$<HTMLTextAreaElement>("#c-text").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  const force = e.metaKey || e.ctrlKey;
  if (!force && (e.shiftKey || e.altKey || coarse())) return;
  e.preventDefault();
  if (!$<HTMLButtonElement>("#c-send").disabled) $<HTMLFormElement>("#composer").requestSubmit();
});
$("#c-stop").addEventListener("click", async () => {
  if (!S.current) return;
  await api(`api/items/${S.current}/stop`, { method: "POST" }).catch(() => {});
});
$("#delete").addEventListener("click", () => {
  S.confirming = true;
  paintResult();
  $<HTMLButtonElement>("#delete-no").focus();
});
$("#delete-no").addEventListener("click", () => {
  S.confirming = false;
  paintResult();
});
$("#delete-yes").addEventListener("click", async () => {
  const id = S.current;
  if (!id) return;
  deleting = id;
  try {
    await api(`api/items/${id}`, { method: "DELETE" });
    S.items = S.items.filter((d) => d.id !== id);
    location.hash = "#/";
  } catch (err) {
    deleting = null;
    S.confirming = false;
    S.composerError = err instanceof ApiError ? err.code : "internal";
    paint();
  }
});

$<HTMLSelectElement>("#c-model").addEventListener("change", (e) => {
  if (S.current) picks.set(S.current, (e.target as HTMLSelectElement).value);
  paintConvo();
});
$<HTMLSelectElement>("#f-model").addEventListener("change", (e) => {
  formModel = (e.target as HTMLSelectElement).value;
});
// Choices older than 30 s are asked for again when a picker is about to open.
for (const sel of ["#f-model", "#c-model"]) {
  for (const type of ["focus", "pointerdown"]) $(sel).addEventListener(type, () => {
    if (Date.now() - M.at > 30_000) void loadModels();
  });
}

window.addEventListener("hashchange", route);
setInterval(paintList, 60_000);
paint();
void loadModels();
await loadItems();
route();
if (!HASH.test(location.hash)) paint();
openLive();
