# OCS AI 答题器端到端验证

> 答案解析、选项匹配、多候选、计算题和兜底策略的完整说明见 [../AI_ANSWERER_CHANGES.md](../AI_ANSWERER_CHANGES.md)。
>
> **交付包说明**：为控制体积，交付包中的 `e2e/` 仅包含测试脚本和 `artifacts/` 证据，不包含 Chrome for Testing、ScriptCat 扩展和测试 profile。下方“运行”步骤适用于包含这些本地环境的开发工作区；只查看结果请直接打开 `artifacts/result.json` 和截图。

这套脚本用于在真实浏览器里验证改造后的 `ocs.user.js`：

1. Chrome for Testing 137 加载 **ScriptCat 1.5.1** 扩展
2. ScriptCat 中安装 `../ocsjs/dist/ocs.user.js`（v5.11.0）
3. 打开模拟超星章节测验页面
4. 在 OCS 全局设置里把答题方式切到“仅使用 AI 大模型”，填写 mock 接口
5. OCS 识别题目 → 请求本地 OpenAI 兼容 mock 接口 → mock 返回带推理过程和干扰项的自由文本（`1+1=2`, `B 不对`, `故选 A`）→ OCS 选出选项 A（文本 2）→ 调用 `btnBlueSubmit()` / `submitCheckTimes()` 完成提交

全过程使用 **fake-key / mock-model**，不会请求真实大模型。

## 运行

```powershell
# Playwright Core 复用 ocs-desktop 已安装的依赖
$env:NODE_PATH = 'F:\workspace\ocsjs-research\ocs-desktop\packages\app\node_modules'

# 可选：重建干净 profile（已执行过；产物是 profile-e2e-base）
node setup-profile.js

# 执行端到端验证
node run-e2e.js
```

`run-e2e.js` 每次会从 `profile-e2e-base` 复制一个干净的 `profile-e2e`，所以会重新通过 UI 配置 AI，不依赖上一次运行的状态。

`profile-e2e` 是最后一次运行留下的已配置 profile；`profile-e2e-base` 是未配置但已安装 ScriptCat + OCS 的干净基线。要复用它们，需要按脚本里的 `--disable-extensions-except`、`--load-extension`、`--host-resolver-rules` 参数启动 Chrome，不能只双击 profile 目录。

## 页面/接口

- 测试页：`http://mock.chaoxing.com:18080/knowledge/cards`
- 配置页：`http://mock.chaoxing.com:18080/setup`
- mock API：`http://127.0.0.1:18080/v1/chat/completions`
- mock API 会校验：
  - `Authorization: Bearer fake-key`
  - `model: mock-model`
  - 题目提示词里包含模拟题干和选项
  - 返回内容刻意使用“带推理过程 + 多个干扰候选 + 故选 A”的自由文本，而不是干净 JSON，用来验证自由文本解析、多候选处理和 1+1 计算题匹配

`mock.chaoxing.com` 通过 Chrome 的 `--host-resolver-rules` 指向 `127.0.0.1`。

## 产物

- `artifacts/result.json`：完整断言结果和 mock API 请求摘要
- `artifacts/01-ai-settings.png`：OCS 全局设置中的 AI 配置
- `artifacts/02-question-page.png`：测试页和 OCS 面板
- `artifacts/03-answer-selected.png`：从自由文本中解析出 A，并自动选中文本 `2`
- `artifacts/04-submitted.png`：提交/确认函数已调用
- `artifacts/tutorial-01-chrome-extensions.png`：教程截图，Chrome 扩展页与开发者模式
- `artifacts/tutorial-02-scriptcat-dashboard.png`：教程截图，ScriptCat 中已安装的 OCS
- `artifacts/tutorial-03-scriptcat-install.png`：教程截图，ScriptCat 首次安装页

## 说明

- 模拟页面复刻的是 OCS 超星学习通「章节测验」路径依赖的最小 DOM：iframe 内 `.TiMu` 题目、`.after` 选项、`.testTit_status`，以及页面全局的 `attachments`、`btnBlueSubmit()`、`submitCheckTimes()`。
- 这是对 OCS 集成链路的验证，不等同于验证真实超星线上页面的兼容性；真实平台改版后仍可能变化。
- 控制台可能出现 OCS 后台同步/更新模块的 GM 请求失败日志，它们不在答题链路上，不影响本验证的断言。

## 一键部署测试

一键部署程序位于 `../一键部署_OCS_AI答题器/`。本目录保留两组证据：

- `artifacts/one-click-cold-launch.png`：Edge 159 冷启动后 OCS 自动打开 AI 设置；
- `artifacts/launcher-layout.png`：真实启动器窗口布局（1699×828 CSS，DPR 1.5）。

详细实现、定制点和测试记录见 [../一键部署_OCS_AI答题器/一键部署_实现与测试说明.md](../一键部署_OCS_AI答题器/一键部署_实现与测试说明.md)。

最终的构建回归 E2E 已于 2026-12-23 重跑通过（9 项断言全部为 true）；上方 `artifacts/result.json` 为本次重跑结果。
