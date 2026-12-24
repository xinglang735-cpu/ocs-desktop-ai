# OCS Desktop AI 答题集成版

> **OCS Desktop `3.14.1-ai.1`** · 内置 OCS 用户脚本 **`5.11.1-ai.1`** · Windows 10 / 11 x64
>
> 基于 [OCS Desktop](https://github.com/ocsjs/ocs-desktop) 3.14.1 与 [OCS 网课助手](https://github.com/ocsjs/ocsjs) 5.11.0 的 **AI 答题增强修改版**（非官方）。
>
> ⚠️ **非官方修改版**：与 OCS 原作者及 ocsjs 团队无关，不代表官方发布。原项目版权归其作者所有（MIT），详见 [NOTICE.md](NOTICE.md) 与 [LICENSE](LICENSE)。

---

## 这个项目做了什么

不是外挂一个启动器，而是把「AI 答题」做进 OCS Desktop 本体：

- **左侧新增「✨ AI 答题」页面**：全局默认配置 + 每个内置浏览器独立配置（跟随全局 / 自定义）。
- **按浏览器下发 AI 配置**：浏览器启动时，worker 通过本地路由 `/ocs-ai-config`（`auth-token` 校验）把该浏览器的 AI 配置注入内置 OCS 用户脚本；两个浏览器同时运行互不影响。
- **内置 AI 版 OCS 用户脚本 `5.11.1-ai.1`**：内置在安装包中、由本机服务 `http://localhost:15319/ocs-ai/ocs.user.js` 托管；不再从官方 CDN 拉取 `ocs.user.js`，旧官方脚本条目自动迁移。
- **AI 答案解析增强**：自由文本推理、JSON、多候选、计算题、标点/空格、选项归一化、匹配失败不猜选项等（详见 [docs/AI_ANSWERER_CHANGES.md](docs/AI_ANSWERER_CHANGES.md)）。
- **自动更新永久禁用**：主进程硬关闭 + 设置页开关置灰，避免官方新版覆盖 AI 功能。
- **一键修补程序**：不重装，把已安装的 OCS Desktop 3.14.1 原地修补为 `3.14.1-ai.1`（校验 payload → 备份 → 覆盖 → 逐文件校验 → 失败回滚 → 更新卸载登记 → 自动启动）。
- **完整验证记录**：包含 AI 答题端到端验证、双浏览器隔离测试，以及 **「APP / 浏览器实际安装的脚本是不是 AI 版」的逐字节核对记录**。

---

## 下载（Releases）

安装包与一键修补 zip 体积较大，已放在 **Releases**：

- **[v3.14.1-ai.1 发布页](https://github.com/xinglang735-cpu/ocs-desktop-ai/releases/tag/v3.14.1-ai.1)**
  - `ocs-3.14.1-ai.1-setup-win-x64.exe` — **安装包（推荐）**；沿用原 appId 与数据目录
  - `ocs-3.14.1-ai.1-setup-win-x64.zip` — 便携版 ZIP
  - `OCS_APP-oneclick-patcher_3.14.1-ai.1.zip` — **一键修补程序**（已装 3.14.1 时用，不重装；解压后目录为 `OCS_APP一键修补_3.14.1-ai.1/`，内含 `payload/` 与 `一键修补OCS.cmd`）

> 注：GitHub Releases 会替换资源文件名里的中文，因此一键修补 zip 的资源名用英文 `OCS_APP-oneclick-patcher_3.14.1-ai.1.zip`；压缩包内容与原交付的 `OCS_APP一键修补_3.14.1-ai.1.zip` 完全一致（SHA-256 见下）。

各文件 SHA-256 见 Release 说明与下文「版本与指纹」。

---

## 目录结构

```text
.
├─ README.md                    本文件
├─ LICENSE                      MIT（本仓库新增与修改部分）
├─ NOTICE.md                    版权、上游归属、第三方组件与商标声明（含上游 MIT 版权）
├─ ai-script/                   内置 AI 版 OCS 用户脚本（可直接查看）
│  ├─ ocs.user.js               5.11.1-ai.1，1,015,332 字节
│  └─ ocs.meta.js
├─ docs/                        交付说明、修改说明、核对记录、使用教程
├─ evidence/                    交付验收截图 / 脱敏报告 / 测试摘要
├─ patcher/                     一键修补程序（脚本 + payload 清单 + 测试记录）
├─ source/                      修改后的完整源码快照 + 未提交改动 diff
│  ├─ ocs-desktop/              改为 3.14.1-ai.1 的桌面端源码（312 个文件）
│  ├─ ocsjs/                    AI 答案解析 / 同步脚本源码（145 个文件）
│  └─ patches/                  ocs-desktop_修改.diff、ocsjs_修改.diff、新增文件副本
└─ tests/e2e/                   端到端测试脚本 + 结果证据（不含浏览器/测试 profile）
```

> **关于安装包**：安装包（exe / 便携 zip）与一键修补的 `payload` 二进制体积较大（数百 MB），**未纳入 Git 仓库**，请从 [Releases](https://github.com/xinglang735-cpu/ocs-desktop-ai/releases/tag/v3.14.1-ai.1) 下载。
> `patcher/OCS_APP一键修补_3.14.1-ai.1/payload-manifest.json` 保留了全部 30 个目标文件的 SHA-256 清单，可用于核验或自行组装 payload。

---

## 你需要先看的那份 MD（本轮核对记录）

- **[本轮核对_实际脚本是否AI版_20261223.md](docs/本轮核对_实际脚本是否AI版_20261223.md)**
  —— 核对「用户贴出的脚本、APP 内置、APP 本地服务下发、ScriptCat 实际安装并启用」是不是同一份 AI 版：
  - 4 处脚本内容逐字节一致，大小均 1,015,332 字节；
  - SHA-256 均为 `7f9b82b1bfb8d90443040f0ff8254e4306f05c72c3e7511c5985bbc1bbf0ddd3`；
  - ScriptCat 中版本 `5.11.1-ai.1`、`status = 1`（启用）；
  - 浏览器/APP 中搜不到旧官方 `5.11.0` 或 `cdn.ocsjs.com/ocs.user.js`。

---

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [docs/本轮核对_实际脚本是否AI版_20261223.md](docs/本轮核对_实际脚本是否AI版_20261223.md) | 本轮核对：APP / 本地服务 / ScriptCat 实际脚本与 AI 版是否一致（**保留**） |
| [docs/OCS桌面版_AI答题集成_交付说明.md](docs/OCS桌面版_AI答题集成_交付说明.md) | 3.14.1-ai.1 完整交付说明：功能、安装、AI 配置、安全、源码改动清单、哈希 |
| [docs/AI_ANSWERER_CHANGES.md](docs/AI_ANSWERER_CHANGES.md) | AI 答案解析与选项匹配增强的详细说明（多候选、计算题、兜底等） |
| [docs/OCS_AI_Answerer_Tutorial_CN.md](docs/OCS_AI_Answerer_Tutorial_CN.md) | AI 答题器图文使用教程 |
| [docs/源码修改说明.md](docs/源码修改说明.md) | 修改文件总览与关键实现位置 |
| [docs/测试摘要.md](docs/测试摘要.md) | 双浏览器 AI 配置隔离等验收摘要 |
| [patcher/OCS_APP一键修补_3.14.1-ai.1/修补说明与测试记录.md](patcher/OCS_APP一键修补_3.14.1-ai.1/修补说明与测试记录.md) | 一键修补程序原理、安全措施与实测记录 |
| [tests/e2e/README.md](tests/e2e/README.md) | 端到端验证（Chrome for Testing + ScriptCat + 真实 ocs.user.js） |

---

## 版本与指纹

| 项目 | 版本 | 说明 |
| --- | --- | --- |
| OCS Desktop | `3.14.1-ai.1` | 基于 3.14.1；`package.json` / 安装包 / 卸载登记统一为 `3.14.1-ai.1` |
| 内置 OCS 用户脚本 | `5.11.1-ai.1` | `ai-script/ocs.user.js`；1,015,332 字节 |
| 脚本 SHA-256 | `7f9b82b1bfb8d90443040f0ff8254e4306f05c72c3e7511c5985bbc1bbf0ddd3` | 与 APP 内 `resources/ai/ocs.user.js` 一致 |

安装包指纹（体积较大，未入库，供核对；详见交付说明）：

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| `ocs-3.14.1-ai.1-setup-win-x64.exe` | 106.56 MB | `9ADB558549652DCD795549A1E3D8D97CE9D0CCB42830C79681C72E0BF16D7898` |
| `ocs-3.14.1-ai.1-setup-win-x64.zip` | 147.70 MB | `E0195AAFB477BDEF79D3A79E8612F32DDBA0CF1B2B9CEE9A75DDE5601E71A1AB` |
| `OCS_APP-oneclick-patcher_3.14.1-ai.1.zip`（原 `OCS_APP一键修补_3.14.1-ai.1.zip`） | 156.19 MB | `B79D1E04C3035A6E69B304C1FAC482BB94A77B3FBEDF6D406B88334F2AA2CCE6` |

---

## 使用（简版）

### 1) 已有 OCS Desktop 3.14.1：一键修补（不重装）

1. 从 [Releases](https://github.com/xinglang735-cpu/ocs-desktop-ai/releases/tag/v3.14.1-ai.1) 下载 `OCS_APP-oneclick-patcher_3.14.1-ai.1.zip` 并解压（内含 `payload/` 与 `一键修补OCS.cmd`）；
2. 双击 `一键修补OCS.cmd`（或运行 `patch-ocs.ps1`）；
3. 程序会自动查找本机已安装的 OCS Desktop，必要时倒计时关闭其进程，备份后原地覆盖并逐文件校验；
4. 成功后自动启动 APP；左下角版本应显示 `3.14.1-ai.1`。

详见 [patcher/OCS_APP一键修补_3.14.1-ai.1/README_先读我.txt](patcher/OCS_APP一键修补_3.14.1-ai.1/README_先读我.txt)。

### 2) 全新安装

从 [Releases](https://github.com/xinglang735-cpu/ocs-desktop-ai/releases/tag/v3.14.1-ai.1) 下载并运行 `ocs-3.14.1-ai.1-setup-win-x64.exe`（SHA-256 见上）。  
便携版 ZIP 解压后运行 `OCS Desktop.exe`；如放在 F: 等盘符无法启动，请用压缩包内 `START_If_Cannot_Open.cmd` / `启动（无法启动时用）.cmd`（带 `--no-sandbox`）。

### 3) 配置 AI 答题

1. 打开 APP 左侧「✨ AI 答题」；
2. 填写「全局默认配置」的 Base URL / API Key / 模型名 / 答题方式（仅 AI 或 题库 + AI），可点「测试连接」；
3. 「保存并启用」；
4. 需要给某个浏览器用不同的模型/Key：在「按浏览器配置」里选「自定义」并保存；
5. 回到「浏览器列表」启动对应浏览器（已经在运行的浏览器需重启后生效）。

浏览器内的 OCS 悬浮窗标题会显示 `v5.11.1-ai.1`；脚本的「AI 答题配置同步」会在页面激活时读取 `/ocs-ai-config` 并写入本地设置。

---

## 从源码构建

需要 Node.js ≥ 22 与 pnpm ≥ 10。

```powershell
# 1) 构建 AI 版 OCS 用户脚本
cd source/ocsjs
pnpm install
pnpm build
# 产物：dist/ocs.user.js、dist/ocs.meta.js
# 桌面端内置副本需把 @version 5.11.0 改为 5.11.1-ai.1（见 docs/源码修改说明.md）

# 2) 构建 OCS Desktop
cd ../ocs-desktop
pnpm install
pnpm build
```

说明：`source/ocs-desktop/packages/app/resources/ai/` 已是构建好的 AI 版脚本副本；`source/ocsjs` 中 `dist/` 未入库，需按上面步骤重新构建。  
`source/ocs-desktop` 的 `.gitignore` 会忽略 `node_modules/`、`out/`、`releases/` 等；本仓库的源码快照来自 `git ls-files -co --exclude-standard`（不含这些产物）。

---

## 版权与许可

- 本仓库为 **非官方修改版**，基于：
  - **OCS 网课助手**（[ocsjs/ocsjs](https://github.com/ocsjs/ocsjs)）— MIT，Copyright (c) 2022 enncy
  - **OCS Desktop**（[ocsjs/ocs-desktop](https://github.com/ocsjs/ocs-desktop)）— MIT，Copyright (c) 2023-present enncy
- 本仓库的新增与修改部分：Copyright (c) 2026 xinglang735-cpu，以 **MIT** 许可发布（见 [LICENSE](LICENSE)）。
- 上游每个源码目录内均保留了原始 `LICENSE`；完整的第三方组件（Electron / Chromium / Node.js / ScriptCat / 其他 npm 依赖）与商标声明见 [NOTICE.md](NOTICE.md)。
- `ScriptCat`（脚本管理器，GPL-3.0）与 Electron 等运行环境仅随安装包/运行时存在，**不在本仓库的源码快照中**。
- 转载或二次修改请保留 `LICENSE`、`NOTICE.md` 与上游版权声明。

## 免责声明

- 本项目仅供学习、研究与技术交流使用，**请勿用于违反学校/平台规定或法律法规的用途**；使用本项目产生的一切后果由使用者自行承担。
- 本项目与 OCS 官方、ocsjs 团队、相关网课平台均无关联；「OCS」「OCS 网课助手」等名称与标识归原权利人所有。
- 第三方 AI 接口（Base URL / API Key / 模型）由使用者自行提供，本仓库不包含任何真实 API Key。
