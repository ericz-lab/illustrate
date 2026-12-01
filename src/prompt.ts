/**
 * What the server says to the illustrator agent. The standing rules (where to write, plan.json's
 * shape, how pictures are made, what to do on a failure) live in agents/illustrator.md; every
 * message repeats the item directory, because it is the only place the agent may write, and every
 * follow-up carries the current plan as a short summary.
 */
import { nn, type Plan } from "./files.ts";
import type { Count, Item } from "./store.ts";

/** About 1.7 minutes a picture on the picture model this was built against. */
export const minutesFor = (pictures: number) => Math.max(1, Math.round(pictures * 1.7));

const COUNT_TEXT: Record<Count, string> = {
  auto: "decide with the skill's own rule: usually 4 to 8; 1 to 3 when the article is short; never more than 9. Fewer is better than padding.",
  "1-3": "between 1 and 3.",
  "4-6": "between 4 and 6.",
  "7-9": "between 7 and 9 (fewer only if the article truly has fewer places that need a picture; then say why).",
};

const head = (dir: string) => [
  `Item directory (absolute; write only here): ${dir}`,
  `The article: ${dir}/article.md (read it whole; never change it).`,
];
const request = (text: string) => ["The person's message:", "<<<", text.trim(), ">>>"];

export function firstMessage(item: Item, dir: string): string {
  const lines = [
    "[Article Illustrations] Plan pictures for an article with the ian-xiaohei-illustrations skill. The person filled in the app's form, which answers everything the skill would ask: do not ask, start now.",
    "",
    ...head(dir),
    "",
    `How many pictures: ${COUNT_TEXT[item.count]}`,
    "",
  ];
  if (item.mode === "confirm") {
    lines.push(
      "This turn: plan only. Do the skill's steps 1 and 2: read the article, choose the paragraphs that need a picture, and write the shot list to plan.json (every shot with status \"planned\") and each picture's full prompt to prompts/NN.txt (from references/prompt-template.md). Do not draw any picture this turn: the person checks the list in the page and then asks you to draw the ones they keep.",
      "End with one or two plain sentences on the list (how many pictures and why there).",
    );
  } else {
    lines.push(
      "This turn: plan and draw. First write plan.json (every shot \"planned\") and prompts/NN.txt for each shot, then draw the shots one by one in order with scripts/space-image.ts, setting each shot's status in plan.json right after its picture is made or fails.",
      "End with two or three plain sentences: how many pictures, which came out best, any that failed and the exact error.",
    );
  }
  return lines.join("\n");
}

/** The plan as one line per shot, for the head of a follow-up. */
export function planSummary(plan: Plan | null): string[] {
  if (!plan) return ["There is no valid plan.json yet: write it first (read the article, then plan)."];
  if (!plan.shots.length) return ["plan.json has no shots."];
  return [
    "Current plan (plan.json; read it again before changing it):",
    ...plan.shots.map((s) => {
      const state = s.status === "failed" ? `failed: ${s.error ?? "no error recorded"}` : s.status === "drawn" ? `drawn (${s.file})` : "planned, not drawn";
      return `${s.n}. ${s.topic} [${state}]`;
    }),
  ];
}

/** A follow-up into the session: the directory, the plan as it stands, the person's words. */
export function followUpMessage(dir: string, plan: Plan | null, text: string, fresh = false): string {
  return [
    `[Article Illustrations] A follow-up about the pictures in ${dir}.`,
    ...(fresh ? ["This is a new session: you do not have the earlier conversation. Read the article, plan.json and the prompts/ files before acting."] : []),
    ...head(dir),
    "",
    ...planSummary(plan),
    "",
    ...request(text),
    "",
    "\"Picture N\" or \"图 N\" means shot n = N. To change a picture, follow the change rules in your instructions (the current picture is the --ref). Update plan.json after every picture. End with one or two plain sentences on what changed.",
  ].join("\n");
}

/** "Draw these": the kept shots, and the ones the person removed from the list. */
export function drawMessage(dir: string, plan: Plan | null, keep: number[], drop: number[], fresh = false): string {
  const list = (ns: number[]) => ns.join(", ");
  const lines = [
    `[Article Illustrations] The person checked the plan in ${dir} and asks you to draw it.`,
    ...(fresh ? ["This is a new session: read the article, plan.json and the prompts/ files first."] : []),
    ...head(dir),
    "",
    ...planSummary(plan),
    "",
  ];
  if (drop.length) lines.push(`First remove shot${drop.length > 1 ? "s" : ""} ${list(drop)} from plan.json (and delete nothing else; keep the other shots' numbers as they are).`);
  lines.push(
    `Draw shot${keep.length > 1 ? "s" : ""} ${list(keep)}, one at a time in that order, each with its prompts/NN.txt and scripts/space-image.ts. Set its status in plan.json right after each picture (drawn, or failed with the script's exact error). If one fails, stop there as your instructions say.`,
    "End with two or three plain sentences: what was drawn, which came out best, anything that failed.",
  );
  return lines.join("\n");
}

/** Redraw: the same prompt, a new picture; the old one goes to history (the script does it). */
export function redrawMessage(dir: string, plan: Plan | null, n: number, retry: boolean, fresh = false): string {
  const s = plan?.shots.find((x) => x.n === n);
  return [
    `[Article Illustrations] ${retry ? "Try picture" : "Redraw picture"} ${n} in ${dir}.`,
    ...(fresh ? ["This is a new session: read plan.json first."] : []),
    ...head(dir),
    "",
    ...planSummary(plan),
    "",
    retry
      ? `Picture ${n} failed last time${s?.error ? ` (${s.error})` : ""}. Draw it once more with the same prompt: bun scripts/space-image.ts --prompt-file ${dir}/prompts/${nn(n)}.txt --out ${dir}/${s?.file ?? `images/${nn(n)}-picture.png`}`
      : `Draw a new version with the same prompt, unchanged: bun scripts/space-image.ts --prompt-file ${dir}/prompts/${nn(n)}.txt --out ${dir}/${s?.file ?? `images/${nn(n)}-picture.png`} (the script moves the old picture into history; do not delete anything).`,
    "Then set the shot's status in plan.json (drawn, or failed with the exact error) and end with one plain sentence.",
  ].join("\n");
}
