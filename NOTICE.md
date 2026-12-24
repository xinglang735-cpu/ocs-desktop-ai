# NOTICE — 版权与第三方归属声明

本文件汇总本仓库的版权归属、上游来源、第三方组件与商标声明。**本仓库是非官方修改版**，与 OCS 官方、ocsjs 团队及任何网课平台均无关联。

## 1. 本仓库

- **项目名**：OCS Desktop AI 答题集成版（OCS Desktop `3.14.1-ai.1` + 内置 OCS 用户脚本 `5.11.1-ai.1` + 一键修补程序 + 验证记录）
- **维护者**：xinglang735-cpu（GitHub）
- **新增与修改部分**：Copyright (c) 2026 xinglang735-cpu，以 MIT 许可发布，见 [LICENSE](LICENSE)。
- **性质**：对下列上游开源项目的非官方修改（derivative work）。

## 2. 上游项目（MIT）

### 2.1 OCS 网课助手 / ocsjs

- 仓库：<https://github.com/ocsjs/ocsjs>
- 许可证：MIT — Copyright (c) 2022 enncy
- 原 `LICENSE` 保留在 [`source/ocsjs/LICENSE`](source/ocsjs/LICENSE)
- 本仓库的修改：AI 答案解析与选项匹配增强（`ai.answer.parser.ts`、`ai.answerer.ts` 等）、AI 答题配置同步 `aiConfigSync`、AI 版用户脚本构建等；对应源码位于 [`source/ocsjs`](source/ocsjs)，未提交改动见 [`source/patches/ocsjs_修改.diff`](source/patches/ocsjs_修改.diff)。

### 2.2 OCS Desktop / ocs-desktop

- 仓库：<https://github.com/ocsjs/ocs-desktop>
- 许可证：MIT — Copyright (c) 2023-present enncy
- 原 `LICENSE` 保留在 [`source/ocs-desktop/LICENSE`](source/ocs-desktop/LICENSE)
- 本仓库的修改：左侧「AI 答题」页面、按浏览器 AI 配置与 `/ocs-ai-config` 下发、内置 AI 版 OCS 用户脚本托管（`/ocs-ai/ocs.user.js`）、旧官方脚本迁移、自动更新永久禁用、构建配置等；对应源码位于 [`source/ocs-desktop`](source/ocs-desktop)，未提交改动见 [`source/patches/ocs-desktop_修改.diff`](source/patches/ocs-desktop_修改.diff)。

### 2.3 上游许可文本

本仓库整体以 MIT 许可发布；上游 MIT 许可要求保留版权声明与许可声明。本仓库通过以下方式满足：

- 根目录 [`LICENSE`](LICENSE) 为本仓库（修改与新增部分）的标准 MIT 许可，版权人 xinglang735-cpu；
- `source/ocs-desktop/LICENSE`、`source/ocsjs/LICENSE` 保留上游原始许可文件（Copyright (c) 2023-present enncy、Copyright (c) 2022 enncy）；
- 本 NOTICE 记录上游项目的版权与来源；上游 MIT 许可的版权与许可声明通过上述文件随附于仓库中。

## 3. 第三方组件

以下组件**不在本仓库的源码快照中**（详见各源码目录的 `package.json` / 依赖锁定文件）；它们仅可能出现在运行环境或由维护者另行分发的安装包 / 便携版中，并受其各自许可证约束：

| 组件 | 用途 | 许可证 / 说明 |
| --- | --- | --- |
| Electron / Chromium / Node.js | OCS Desktop 运行时与内置浏览器 | 各自的开源许可证（MIT / BSD 等）；见发行包内 LICENSE 文件 |
| ScriptCat 脚本猫 `1.5.1` | 浏览器用户脚本管理器 | GPL-3.0；<https://github.com/scriptscat/scriptcat> |
| Tampermonkey 油猴 `5.5.1` | 可选用户脚本管理器 | GPL-3.0（随 OCS 内置扩展提供）；<https://www.tampermonkey.net> |
| 其他 npm / Python 依赖 | 构建与运行依赖 | 各自许可证，见 `source/*/package.json`、`pnpm-lock.yaml` 及各包内 LICENSE |

> 说明：上表中 ScriptCat / Tampermonkey 在 OCS Desktop 的构建期以扩展 zip / crx 形式内置，**未纳入本仓库**（源码快照由 `git ls-files -co --exclude-standard` 生成，忽略 `resources/extensions/` 等构建产物）。如分发包含这些组件的安装包，请遵守其许可证（GPL-3.0 等）并附带相应许可文本。

其他说明：

- 内置 OCS 用户脚本使用的一些在线资源（如字体解密特征表、通知、更新日志等）由 OCS 官方 CDN 提供，不包含在本仓库中。
- `ai-script/ocs.user.js` 中的 AI 答题功能仅调用使用者自行配置的第三方 OpenAI 兼容接口；仓库不包含任何 API Key 或真实账号凭据。

## 4. 商标与名称

- 「OCS」「OCS 网课助手」「OCS Desktop」等名称、图标与标识归其原权利人所有。
- 本仓库在描述性语境中使用上述名称，仅用于说明代码来源与兼容对象，**不表示官方认可、赞助或关联**。
- 其他商标（如 Electron、Chromium、ScriptCat、Tampermonkey 等）归各自权利人所有。

## 5. 免责声明

- 本项目仅供学习、研究与技术交流使用；请遵守所在学校、网课平台的规定及当地法律法规，**不得用于作弊、代考或其他违规用途**。
- 使用本项目（包括但不限于安装包、AI 答题、一键修补程序）造成的任何后果由使用者自行承担；作者不对使用效果、账号风险、数据损失等作任何保证。
- 若权利人认为本仓库内容侵犯其权益，请通过 GitHub Issue 联系，我们将及时处理。

---

*最后更新：2026-12-24*
