# 源码快照说明

本目录是修改后的**干净源码快照**，不含 `node_modules/`、`out/`、`releases/`、`bin/`、构建缓存等体积大或可再生的产物。

- `ocs-desktop/` — 桌面端源码（312 个文件，约 5.5 MB）。`package.json` 版本 `3.14.1-ai.1`；新增文件包括：
  - `packages/web/src/pages/ai/index.vue`（AI 答题页）
  - `packages/web/src/components/AIConfigForm.vue`（配置表单）
  - `packages/app/resources/ai/ocs.user.js`、`ocs.meta.js`（内置 AI 版 OCS 脚本）
- `ocsjs/` — OCS 用户脚本源码（145 个文件，约 2.2 MB）。包含 AI 答案解析器 `packages/core/src/core/answer-wrapper/ai.answerer.ts`、`ai.answer.parser.ts`、`packages/scripts/src/utils/ai-answerer.ts`、`aiConfigSync` 等；以及 `tests/ai-answerer.test.ts`。
- `patches/` — 相对上游原始代码的未提交改动 diff：
  - `ocs-desktop_修改.diff`
  - `ocsjs_修改.diff`
  - `新增文件/` — git diff 无法包含的未跟踪文件副本

## 与上游的关系

- `ocs-desktop` 基于 [ocsjs/ocs-desktop](https://github.com/ocsjs/ocs-desktop)（MIT，© 2023-present enncy）。
- `ocsjs` 基于 [ocsjs/ocsjs](https://github.com/ocsjs/ocsjs)（MIT，© 2022 enncy）。
- 两个源码目录内均保留上游原始 `LICENSE`。

## 快照生成方式

在两个原始工作区（`F:\workspace\ocsjs-research\ocs-desktop`、`F:\workspace\ocsjs-research\ocsjs`）中执行：

```powershell
git -c core.quotepath=false ls-files -co --exclude-standard
```

然后按该文件清单复制（包含已修改文件与新增未跟踪文件，排除被 `.gitignore` 忽略的构建产物/依赖）。  
本仓库中再提交了 `README.md`、`LICENSE`、`NOTICE.md` 与文档、脚本等。

## 构建提示

- OCS 用户脚本：`cd source/ocsjs && pnpm install && pnpm build`（产物 `dist/ocs.user.js`，需把版本从 `5.11.0` 改为 `5.11.1-ai.1` 后复制到桌面端内置资源）。
- 桌面端：`cd source/ocs-desktop && pnpm install && pnpm build`。
- 详细修改清单见 [`../docs/OCS桌面版_AI答题集成_交付说明.md`](../docs/OCS桌面版_AI答题集成_交付说明.md) 第 8 节与 [`../docs/源码修改说明.md`](../docs/源码修改说明.md)。
