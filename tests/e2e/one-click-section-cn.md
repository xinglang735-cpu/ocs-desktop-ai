## 11. 一键部署（2026-12-23 追加）

### 11.1 做了什么

新增 `一键部署_OCS_AI答题器/`：用户不再需要手动装扩展、导入脚本、打开设置。双击 `一键启动OCS答题.cmd` 后：

1. 启动器用系统 Microsoft Edge 打开一个**独立浏览器 profile**；
2. profile 里已经装好定制 ScriptCat 1.5.1 和最终版 OCS；
3. 先显示 5 秒引导页（避开扩展冷启动注册时机），随后进入本地配置页；
4. OCS 自动打开「通用 → 全局设置 → AI 答题」，自动选中「仅使用 AI 大模型」，展示 Base URL / API Key / 模型名；
5. 用户填写并「保存并启用」后，直接打开学习平台即可使用。

### 11.2 关键改动

| 模块 | 改动 | 目的 |
|---|---|---|
| `ocsjs/scripts/build-core.js` | `@match` 增加 `file:///*ocs-setup.html*` | 只让本地配置页触发 OCS，不影响课程页面 |
| `ocsjs/packages/scripts/entry.js` | 顶级页面写入 `data-ocs-ready`；新增 `ocs_ai_setup` 模式：自动切全局设置、选 AI 模式、定位 AI 字段、把面板固定在左侧 | 实现“打开即到 AI 设置”和自动刷新兜底 |
| `一键部署_OCS_AI答题器/extensions/scriptcat-1.5.1/manifest.json` | 写入固定 `key`，扩展 ID 固定为 `jojfdfhhhdahkgiidbgjbhhkfpcdadcn` | 文件夹换路径后扩展存储和 userScripts 许可仍匹配 |
| `.../src/service_worker.js`（定制） | 关闭 `runtime.onInstalled("install")` 自动打开安装完成文档页 | 避免 `--load-extension` 每次启动多开一个文档标签 |
| `.../edge-profile/` | 预装 OCS 并开启“允许用户脚本”；清理账号、Cookie、历史、缓存等个人数据 | 免手动配置、开箱可用且交付时不含个人数据 |
| `.../launch.ps1` + `.cmd` + 引导/配置页 | 检测 Edge、拼参数、启动独立 profile；5 秒 bootstrap；失败刷新兜底 | 用户只需双击一次 |

### 11.3 为什么用系统 Edge，而不是打包 Chrome

- 本机 Chrome 159、Edge 159 都做了实测：Chrome 159 已不通过 `--load-extension` 加载本地 ScriptCat；Edge 159 可以。
- 因此选择系统 Edge，避免把 369 MB 的 Chrome for Testing 再塞进交付包；一键包只增加约 22 MB（ScriptCat 约 17 MB + profile 约 4.3 MB）。
- 代价：一键部署依赖本机安装 Edge。若目标电脑没有 Edge，启动器会弹窗提示，可改用手动安装教程。

### 11.4 测试结果

- 冷启动（ASCII 路径）：bootstrap → 配置页；`data-ocs-ready=1`；OCS 容器存在；25 个 config 元素；AI 模式自动选中；
- 冷启动（中文 + 空格路径）：同样通过；启动器实际窗口标题为「OCS AI 答题 · 一键配置」；
- 路径可移植：换目录后扩展 ID、`user_scripts_enabled`、OCS 注入均保持正常；
- Profile 清理：交付前扫描邮箱/姓名/账号 ID 0 命中；profile 约 4.3 MB；`user_scripts_enabled=true`；
- E2E（最终构建重跑）：9 项断言全部通过，最终 `selected=["2"]`、`submitted=true`、`confirmed=true`；
- 构建内置 resolver：256/256 通过。

### 11.5 限制与注意

- 依赖 Edge 的 `--load-extension`；Edge 未来版本若调整，需要重新验证或改用手动安装。
- 首次启动约 5 秒；机器较慢时，配置页会自动带 `retry=1` 刷新一次。
- 使用后 `edge-profile` 会包含 API Key、课程平台登录态；**不要直接分享用过的文件夹**，分享请用原始 zip 重新解压的干净副本。
- 交付状态的 profile 不包含真实 API Key；截图中的 `fake-key` / `mock-model` 仍只用于本地 E2E。

详细实现与更多测试记录见 [一键部署_OCS_AI答题器/一键部署_实现与测试说明.md](一键部署_OCS_AI答题器/一键部署_实现与测试说明.md)。

