# Article Illustrations（文章配图）

Paste an article and an agent plans where it needs pictures and draws hand-drawn pictures for it; each picture can be redrawn, changed or restored on its own.

贴一篇文章，智能体规划在哪里配图、画出手绘风的配图，每张都能单独重画、修改或恢复旧版。

An app for [ai-space](https://github.com/ericz-lab/ai-space): an open-source agent skill with a page, so the work happens in a window instead of a terminal.

## Skill source

This app is built on **Ian Xiaohei Illustrations**, a skill created by Ian. The skill, the recurring character 小黑 (Xiaohei) and the example pictures are Ian's work; this repository adds the page and the server around them.

| Skill | Author | Licence | Commit used | Where it is here | Changes |
| --- | --- | --- | --- | --- | --- |
| [Ian Xiaohei Illustrations](https://github.com/helloianneo/ian-xiaohei-illustrations) | Ian | MIT | `8961915` | skills/ian-xiaohei-illustrations/ | `SKILL.md` and `references/` unchanged; 4 of the 14 example pictures, scaled down to 1024 px wide |

The upstream `LICENSE` and `NOTICE.md` are kept with the copy. Every AI capability goes through the Space's own interfaces; the app holds no model key.

## Install

```sh
space app install illustrate
```

or from the app catalog in the Space's panel.

## What it needs

An agent runtime on the Space (Claude Code or Codex) and a picture model (Settings → Models, tag `illustration`; Settings → Gateway → Pictures). Each picture takes one to two minutes.

## Develop

`AGENTS.md` describes the files, the data layout and the checks. `HOME=$(mktemp -d) bun test` runs the tests.

## Licence

MIT. See `LICENSE`.
