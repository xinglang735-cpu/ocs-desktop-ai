# OCS Desktop AI 答题集成版 · 交付说明

> 版本：**3.14.1-ai.1**（基于 OCS Desktop 3.14.1 源码改造）  
> 内置 OCS 用户脚本：**5.11.1-ai.1**（AI 答题定制版，随桌面软件本地托管，不再从 CDN 拉取）  
> 适用系统：Windows 10 / 11 x64  
> 日期：2026-12-23

---

## 1. 这次改了什么（先看这一段）

这次不是“外挂一个一键启动器”，而是把 AI 答题**做进了 OCS Desktop 桌面软件本体**：

1. **左侧新增「AI 答题」页面**（闪光图标，也可从「工具 → AI 答题」进入）。
2. **全局默认 AI + 每个内置浏览器独立 AI 配置**：
   - 每个浏览器可以选「跟随全局」或「自定义」；
   - 自定义配置只影响该浏览器进程，同一浏览器内的标签页共用一套；
   - 全局默认和每个浏览器的自定义配置都会随软件加密保存。
3. **每个浏览器进程按自己的配置下发**：浏览器启动时，worker 会把「该浏览器」的 AI 配置注入 OCS 用户脚本；两个浏览器同时运行时互不影响。
4. **内置 AI 版 OCS 用户脚本**：软件自动安装并固定使用安装包里的 AI 版 OCS（版本 5.11.1-ai.1），不再使用官方 CDN 的 `ocs.user.js`，避免官方更新把 AI 功能覆盖掉。
5. **AI 接口自检**：AI 答题页提供「测试连接」，由主进程代发请求（支持系统代理 / 手动代理），成功会显示模型响应。
6. **自动更新永久禁用**：主进程启动时不再检查更新；设置页的自动更新开关永久置灰，并加了一行说明；「检查更新」按钮已移除。升级请重新安装新版安装包。
7. **原 OCS 脚本配置页保留**：题库、提交方式、脚本列表等原有功能不变；AI 的接口、密钥、模型、答题方式请在新的「AI 答题」页配置。

---

## 2. 安装 / 升级

### 2.1 推荐：安装包

双击运行：

```text
ocs-3.14.1-ai.1-setup-win-x64.exe
```

- 保持默认安装路径即可（`C:\Users\Admin\AppData\Local\Programs\OCS Desktop`）。
- **沿用原有 appId、应用名和用户数据目录**，因此原 OCS Desktop 的浏览器、脚本、设置都会保留。
- 本安装包未做商业代码签名，Windows SmartScreen 可能提示“已保护你的电脑”；点击「更多信息 → 仍要运行」即可。
- 安装完成后，桌面/开始菜单的 OCS Desktop 快捷方式会指向新版本；首次打开请确认左下角版本为 `3.14.1-ai.1`。

### 2.2 便携版 ZIP

压缩包解压后运行 `OCS Desktop.exe`。

- **建议解压到桌面或 C 盘目录**（例如 `C:\Users\Admin\Desktop\OCS Desktop AI`）。
- 由于本机 Chromium 沙箱对可执行文件所在盘符有限制，**若把便携版放在 F: 等其他盘导致双击无反应/闪退**，请双击压缩包里的 `START_If_Cannot_Open.cmd`（交付文件夹里对应中文名 `启动（无法启动时用）.cmd`）。它会带 `--no-sandbox` 启动，问题即消失；安装到默认路径的安装版不需要这样做。
- 便携版使用独立的用户数据目录（与安装版不同）；要沿用旧配置，请使用安装包升级。

---

## 3. AI 答题使用步骤

### 第一步：打开「AI 答题」页

左侧闪光图标，或顶部「工具 → AI 答题」。

### 第二步：填写全局默认配置

在「全局默认配置」中填写：

| 字段 | 说明 |
| --- | --- |
| 启用 AI 答题 | 打开后才启用 AI；关闭时浏览器回退到原有题库方式 |
| Base URL | OpenAI 兼容接口地址。可填 `https://api.openai.com/v1`、`https://api.deepseek.com/v1`，也可直接填完整的 `.../chat/completions` 地址；只填服务根地址时会按 OCS 规则自动补 `/v1/chat/completions` |
| API Key | 你的模型服务密钥；密码框显示，仅保存在本机加密配置中 |
| 模型名 | 例如 `deepseek-chat`、`gpt-4o-mini` 等，必须是所填接口可用的模型名 |
| 答题方式 | 「仅使用 AI 大模型（推荐）」或「题库 + AI 同时作答」 |
| 发送题目图片 | 仅当模型支持视觉输入时打开；普通文本模型请保持关闭 |

然后：

1. 点「测试连接」：会发一条很小的 chat/completions 请求，验证地址、密钥和模型；
2. 点「保存并启用」：启用并保存配置（软件会自动落盘）；
3. 修改配置后需要**重启对应浏览器**才会生效。

### 第三步：给单个浏览器配置不同的 AI

在「按浏览器配置」中，每个浏览器一行：

- **跟随全局**：使用上方全局默认配置；下方会显示当前生效的摘要；
- **自定义**：展开该浏览器自己的表单，独立填写 Base URL、API Key、模型名、答题方式、是否发送图片；
- 自定义填写完同样点「保存并启用」。可用「从全局复制配置」快速复制后修改。

**隔离规则：**

```text
浏览器 A（自定义 model-A / key-A）  ──► 只拿到 A 的配置
浏览器 B（自定义 model-B / key-B）  ──► 只拿到 B 的配置
浏览器 C（跟随全局）                ──► 拿到全局默认配置
```

> 注意：配置在浏览器启动时注入。已经在运行的浏览器，改完配置后需要关闭并重新启动它；不影响其他正在运行的浏览器。

### 第四步：启动浏览器

回到「浏览器列表」，点击对应浏览器的「启动」。AI 配置会在该浏览器启动时生效，无需再打开浏览器里的 OCS 面板手动填 Key。

---

## 4. 自动更新：已永久禁用

你明确要求“自动更新直接 ban 掉，永久变灰，加一行文字”，已落实为三层：

1. **启动时不检查更新**：`packages/app/index.ts` 不再调用 updater；原“软件更新”启动任务已移除。
2. **更新逻辑硬关闭**：`packages/app/src/tasks/updater.ts` 顶部固定 `UPDATE_PERMANENTLY_DISABLED = true`，`updater()` 在任何网络请求前直接返回，`updateApp()` 直接报错；不存在设置开关或环境变量绕过。
3. **界面永久置灰**：设置 → 通用设置 → 自动更新显示为灰色禁用开关 + “已永久禁用” + “AI 定制版”标记，下面固定一行说明：
   > 此 AI 定制版已永久关闭自动检查与自动更新，避免 OCS 官方版本覆盖 AI 答题功能；如需升级，请重新安装新版安装包。

原「检查更新」按钮已移除；「帮助 → 更新日志」仍是只读的版本说明，不会触发更新。

**以后如何升级？** 重新运行新版安装包覆盖安装即可，数据会保留。

---

## 5. 数据与安全

- **数据兼容**：appId 仍为 `ocs.enncy.cn`，`productName` / `extraMetadata.name` 仍为 `OCS Desktop`，用户数据目录不变（`%APPDATA%\OCS Desktop`）；旧版的浏览器、设置、脚本都会保留。
- **配置存哪里**：全局配置与按浏览器配置都写入渲染端 store 的 `setting.ai`，随原机制加密保存到 `config.json`，不写入明文日志。
- **密钥不落页面**：AI 配置通过浏览器 worker 的本地拦截路由 `/ocs-ai-config` 下发；该路由要求本次运行的内存 `auth-token`（由 OCS 背景脚本通过 GM_xhr 获取），普通页面无法读取；API Key 只保存在主进程/加密 store 与浏览器 OCS 的本地 GM 存储中，不发送给 OCS 官方服务器。
- **测试连接在主进程发请求**：不暴露密钥给渲染层日志；支持系统代理 / 手动代理配置。
- **不调用真实 API**：本次所有验证使用本地 mock 接口和假 Key（`fake-key` 等），没有向你未授权的第三方发送数据。

---

## 6. 验证结果（本次实测）

测试环境：Windows 11、OCS Desktop 3.14.1-ai.1、内置 Chrome for Testing 137、ScriptCat 1.5.1、OCS 5.11.1-ai.1。测试使用隔离的 `--user-data-dir`，不改动你原有的用户数据。

### 6.1 构建与静态检查

| 项目 | 结果 |
| --- | --- |
| `@ocs-desktop/common` 构建 | 通过 |
| App `tsc --noEmit` | 通过 |
| Web `vue-tsc --noEmit` | 通过 |
| `electron-vite build` | 通过 |
| 安装包 / ZIP 构建 | 通过：`ocs-3.14.1-ai.1-setup-win-x64.exe`（106.56 MB）与便携 ZIP（147.7 MB，含 README/启动器） |
| 安装升级与启动 | 通过：旧版 3.14.0 先卸载再安装本版成功；覆盖安装验证通过；安装后启动 User-Agent 为 `OCSDesktop/3.14.1-ai.1`，AI 页面可打开 |

### 6.2 功能验证

| 验证项 | 结果 |
| --- | --- |
| 「AI 答题」页面可打开、全局配置可保存 | 通过（截图 01） |
| 「测试连接」通过主进程请求 mock 接口 | 通过：返回「连接成功，模型 global-model 已响应」，mock 收到 `Bearer global-key` |
| 两个浏览器各自设置自定义 AI 并同时启动 | 通过（截图 02、报告 05）：浏览器 1 收到 `model-browser-one` / `key-browser-one`；浏览器 2 收到 `model-browser-two` / `key-browser-two`，互不串 |
| 浏览器 2 切回「跟随全局」并重启 | 通过（报告 06）：收到全局 `global-model` / `global-key` |
| OCS 用户脚本版本与安装 | 通过：脚本列表显示 `OCS 网课助手 5.11.1-ai.1`，地址为 `http://localhost:15319/ocs-ai/ocs.user.js`，已安装 |
| OCS 侧实际应用每浏览器配置 | 通过（截图 04）：在载入该浏览器 profile 的 OCS 设置中读到答题方式「题库 + AI 同时作答」、Base URL、API Key（掩码）、模型名 `model-ocs-sync`、发送图片开启 |
| 自动更新禁用 | 通过（截图 03）：开关为 `arco-switch-disabled`，无「检查更新」按钮；启动日志中无“软件更新”任务、无 updater 日志 |
| 旧官方 OCS 脚本迁移 | 通过：复制原用户数据（脚本为 `https://cdn.ocsjs.com/ocs.user.js`，版本 5.11.0，无浏览器）测试；启动新版并启动测试浏览器后，脚本 URL 迁移为 `http://localhost:15319/ocs-ai/ocs.user.js`，`info.version` 更新为 `5.11.1-ai.1`；测试页环境检测为 `playwright` |
| 原浏览器数据/配置兼容 | 未覆盖原用户数据；安装包沿用相同 appId 与数据目录 |

### 6.3 证据文件

- 截图 01：`evidence/01-AI答题页-全局默认配置.png`
- 截图 02：`evidence/02-AI答题页-按浏览器自定义.png`
- 截图 03：`evidence/03-自动更新永久禁用.png`
- 截图 04：`evidence/04-OCS侧已收到该浏览器AI配置.png`
- 报告 05：`evidence/05-两个浏览器同时运行-各自收到不同AI配置.json`
- 报告 06：`evidence/06-二号浏览器跟随全局-收到全局配置.json`
- 迁移验证：`evidence/07-旧官方脚本迁移验证.txt`

> 报告中的 `apiKey` 均为测试用假 Key，真实密钥不会出现在证据里；原始报告中的本地令牌已移除。

---

## 7. 已知边界与注意事项

1. **真实大模型未调用**：本轮验证使用 mock API；真实接口的额度、模型能力、响应格式由你的服务商决定。请先用「测试连接」再启动浏览器。
2. **重启生效**：按浏览器 AI 配置在浏览器启动时注入；运行中的浏览器需关闭重开才能换配置。
3. **内置浏览器限制**：桌面端内置 Chrome 137；系统 Edge 159 / Chrome 159 不在本软件管理范围内（Chrome 137 后命令行加载扩展受限），请不要把内置浏览器路径改成 Edge。
4. **登录与题库功能不变**：OCS 的登录、刷课、题库、提交等原有逻辑未被删除；AI 仅接管答题环节（按「答题方式」）。
5. **安全提示**：本版安装包未做受信任的商业代码签名；如组织内分发，建议用你们的代码签名证书对最终安装包/主程序重签并做内部安全评审。
6. **旧官方脚本迁移**：如果原浏览器已装过官方 CDN 版 OCS，软件会优先将脚本条目迁移/更新为内置 AI 版；首次启动后建议到「脚本列表」确认版本为 `5.11.1-ai.1`。若一个 profile 里同时存在旧 OCS，建议关闭浏览器后在脚本管理器中确认只启用 AI 版，再打开章节测试。
7. **请从 C 盘运行便携版**：见 2.2；安装版默认在 C 盘，正常双击即可。
8. **自动更新的边界**：桌面软件自身不再检查/下载/安装更新；OCS 脚本内部的“更新模块”也不应被当作桌面软件升级入口，若发现提示升级 OCS 官方脚本，请不要用它覆盖内置脚本，改由安装新版桌面交付包升级。

---

## 8. 源码修改位置

源码根目录：`F:\workspace\ocsjs-research\ocs-desktop`（桌面端）与 `F:\workspace\ocsjs-research\ocsjs`（OCS 定制脚本）。

### 8.1 桌面端（ocs-desktop）

| 文件 | 修改 |
| --- | --- |
| `packages/common/src/types.ts` | 新增 `AIConfig`、`BrowserAIConfig`、`AIStore`、`AITestResult` 类型 |
| `packages/common/src/types/remote-methods.generated.ts`、`bridge.generated.ts` | `gen:contract` 自动重新生成（`testAI` 方法契约） |
| `packages/app/src/ipc/methods.ts` | 新增 `testAI` 主进程连接测试；按 OCS 相同规则规范化 Base URL，支持代理 |
| `packages/app/src/worker/index.ts` | 每浏览器 AI 配置解析函数 `resolveBrowserAIConfig` + `/ocs-ai-config` 路由（auth-token 校验、启动前注册） |
| `packages/app/src/tasks/startup.server.ts` | 本地托管 `/ocs-ai/ocs.user.js`、`/ocs-ai/ocs.meta.js` |
| `packages/app/src/tasks/updater.ts` | 自动更新硬关闭（early return / 抛错） |
| `packages/app/index.ts` | 移除启动后的“软件更新”任务与 updater 导入 |
| `packages/app/resources/ai/ocs.user.js`、`ocs.meta.js` | 内置 AI 版 OCS（5.11.1-ai.1）；构建时从 OCS 产物复制并改版本 |
| `packages/app/electron.builder.json` | 打包包含 `resources/ai/**/*` |
| `packages/web/src/store/index.ts` | `setting.ai` 默认值与类型；`answerMode` 默认 `ai`，`enabled` 默认 `false`，`browsers` 默认为空 |
| `packages/web/src/pages/ai/index.vue` | 新增 AI 答题整页（全局默认 + 按浏览器配置） |
| `packages/web/src/components/AIConfigForm.vue` | 新增配置表单、测试连接、保存并启用 |
| `packages/web/src/config/index.ts`、`pages/index.vue`、`components/Title.vue` | 侧边栏 AI 图标、路由、工具菜单入口 |
| `packages/web/src/utils/environment.ts` | 官方脚本改为本地内置 AI 脚本地址；不再从远程 userjs 列表取 |
| `packages/web/src/utils/env-bootstrap.ts` | 确保内置 AI 脚本存在；旧官方 OCS 脚本迁移；不再依赖脚本列表为空 |
| `packages/web/src/components/UserScriptListPage.vue` | 本地 AI 脚本来源识别为“官方脚本” |
| `packages/web/src/components/SettingPanel.vue` | 自动更新区域改为永久禁用开关 + 说明文字，移除检查更新按钮与处理函数 |
| `package.json`、`packages/app/package.json` | 版本改为 `3.14.1-ai.1`；`typecheck` 的 web 调用改为直接执行 vue-tsc 文件（本环境 pnpm exec 找不到 bin） |

### 8.2 OCS 定制脚本（ocsjs）

| 文件 | 修改 |
| --- | --- |
| `packages/scripts/src/projects/background.ts` | 新增 `aiConfigSync` 后台脚本：页面 fetch `/ocs-environment`（仅软件启动的浏览器）→ GM_xhr 取本地令牌 → 带令牌 fetch `/ocs-ai-config` → 写入 `common.settings.aiAnswerMode / aiBaseUrl / aiApiKey / aiModel / aiVision`，并通知答题器刷新 |
| `packages/core/src/core/answer-wrapper/ai.answerer.ts` 等 | 上一阶段已实现的 AI 答案器、自由文本解析、多候选/计算题/容错逻辑（本次未改其算法） |
| `dist/ocs.user.js`、`dist/ocs.meta.js` | 重新构建；桌面端副本版本号改为 `5.11.1-ai.1`（用于桌面端脚本更新比较，避免旧版同号跳过更新） |

### 8.3 构建脚本/其他

- `package.json` 版本 `3.14.1-ai.1`，`packages/app/package.json` 版本 `3.14.1-ai.1`。
- 内置扩展 zip 与 manifest 由 `fetch-extensions.js` 按 lock 校验生成；本次从安装版提取了同哈希的 ScriptCat 1.5.1 / Tampermonkey 5.5.1 包，离线构建可复用。
- 本机 `pnpm typecheck`、`pnpm build` 已按上述方式验证；产物在 `releases/`。

---

## 9. 本目录文件

- `OCS桌面版_AI答题集成_交付说明.md`（本文件）
- `ocs-3.14.1-ai.1-setup-win-x64.exe`（安装包）
- `ocs-3.14.1-ai.1-setup-win-x64.zip`（便携版 ZIP；压缩包根目录另含 `README_FIRST.txt`、`START_If_Cannot_Open.cmd`、`OCS_Desktop_AI_README_CN.md`）
- `启动（无法启动时用）.cmd`（便携版辅助启动器；与压缩包内 `START_If_Cannot_Open.cmd` 等价）
- `evidence/`（截图、脱敏测试报告、测试摘要）
- `源码修改/`（桌面端与 OCS 源码 diff、新增文件副本、修改说明）
- `ocs-ai-script/`（内置 OCS 用户脚本与 meta，便于单独查看）

## 10. 最终产物校验值（SHA-256）

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| `ocs-3.14.1-ai.1-setup-win-x64.exe` | 106.56 MB | `9ADB558549652DCD795549A1E3D8D97CE9D0CCB42830C79681C72E0BF16D7898` |
| `ocs-3.14.1-ai.1-setup-win-x64.zip` | 147.70 MB | `E0195AAFB477BDEF79D3A79E8612F32DDBA0CF1B2B9CEE9A75DDE5601E71A1AB` |

安装包已在本机 `C:\Users\Admin\AppData\Local\Programs\OCS Desktop` 覆盖安装为 `3.14.1-ai.1`；桌面快捷方式 `OCS Desktop.lnk` 已更新。原有 `%APPDATA%\OCS Desktop` 用户数据保留；原脚本列表中的官方 OCS（CDN 5.11.0）条目已迁移为内置 AI 版（本地 5.11.1-ai.1）。
