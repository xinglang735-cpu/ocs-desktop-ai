# 内置 AI 版 OCS 用户脚本（5.11.1-ai.1）

- `ocs.user.js` — OCS 网课助手 · AI 答题定制版，`@version 5.11.1-ai.1`，1,015,332 字节
- `ocs.meta.js` — 同版本 metadata（供更新检查读取）
- SHA-256：`7f9b82b1bfb8d90443040f0ff8254e4306f05c72c3e7511c5985bbc1bbf0ddd3`

这是 OCS Desktop `3.14.1-ai.1` 安装包内 `resources/ai/` 下的内置脚本，运行期由本机服务 `http://localhost:15319/ocs-ai/ocs.user.js` 托管，并由 APP 在启动内置浏览器时预下载、交给 ScriptCat 安装（请见 [../docs/本轮核对_实际脚本是否AI版_20261223.md](../docs/本轮核对_实际脚本是否AI版_20261223.md)）。

与旧官方版（5.11.0）的差异包括：

- AI 答题设置：`aiAnswerMode` / `aiBaseUrl` / `aiApiKey` / `aiModel` / `aiVision`，以及「AI 模型答题」「保存并启用」「连接测试」；
- `aiConfigSync`（“AI 答题配置同步”）：页面激活时向 `http://localhost:15319/ocs-ai-config`（带 `auth-token`）拉取该浏览器的 AI 配置，写入脚本本地存储；
- `requestAIAnswerer`、`normalizeAIEndpoint`、`ai.answer.parser` 等答案解析与选项匹配逻辑；
- 自动更新被禁用：桌面端不再从 CDN 拉取官方脚本，内置脚本版本固定为 `5.11.1-ai.1`。

修改与构建方式见 [../source/ocsjs](../source/ocsjs) 与 [../docs/源码修改说明.md](../docs/源码修改说明.md)。
