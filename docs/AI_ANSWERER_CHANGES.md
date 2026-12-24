# OCS AI 答题器：答案解析与选项匹配增强汇总

**给星星狼的修改说明**  
配套图文使用教程：[OCS_AI_Answerer_Tutorial_CN.md](OCS_AI_Answerer_Tutorial_CN.md)  
本次改动聚焦一件事：让 AI 答题器面对“真实大模型不一定只返回一个干净答案”时，也能稳定提取最终答案、匹配页面选项并完成自动作答。  
配置入口和前端交互不变，仍然是 OCS「通用 → 全局设置 → AI 答题」中的 **Base URL / API Key / 模型名**；本次加强的是后端解析与匹配链路。

> **2026-12-23 追加：** 新增「一键部署」程序（双击启动器即可完成环境准备并打开 AI 设置页）。实现、测试与限制见第 11 节；详细技术记录见 [一键部署_OCS_AI答题器/一键部署_实现与测试说明.md](一键部署_OCS_AI答题器/一键部署_实现与测试说明.md)。

---

## 1. 一句话结论

- 自由文本推理、JSON、多个候选、计算题、选项带标点/空格等情况都已覆盖。
- 可明确计算的纯算术题，会**先算数值再匹配选项**；计算结果能唯一匹配时优先采用计算结果。
- 显式最终答复（如“最终答案：B”“故选 B”）优先于推理过程中的临时提及；JSON 的 `final` / `correct_answer` 优先于 `answers`。
- 匹配不上时**不猜选项**：留空该题并给出可读原因，由 OCS 原有提交率/强制提交设置决定整卷是否提交。
- Mock 测试：**17 次 mock 接口请求 + 23 条解析器定向用例**全部通过；构建内置 resolver 回归 **256/256** 通过。
- 真实浏览器 E2E：**Chrome for Testing + ScriptCat + 实际安装的 `ocs.user.js`**，9 项断言全部通过（2026-12-23 最终构建已重跑）。
- 一键部署：双击启动器即可使用内置 ScriptCat + OCS 的独立 Edge，自动打开 AI 设置页；Edge 159 冷启动、中文/空格路径、隐私清理均验证通过。

---

## 2. 本轮改动文件

| 文件 / 模块 | 改动 | 目的与要点 |
|---|---|---|
| [ai.answer.parser.ts](ocsjs/packages/core/src/core/answer-wrapper/ai.answer.parser.ts)（新增） | 新增独立的答案解析与选项匹配引擎 | 负责 JSON/自由文本提取、多候选选择、计算题求值、选项归一化、数值/文本匹配、兜底判断 |
| [ai.answerer.ts](ocsjs/packages/core/src/core/answer-wrapper/ai.answerer.ts) | 删除旧解析逻辑，改为调用新引擎；系统提示词增加“最终答案：X”兜底格式；空答案不再抛异常，而是返回空结果 + 可读原因 | 把“请求模型”和“解析/匹配”解耦；匹配失败时优雅留空 |
| [common.ts](ocsjs/packages/scripts/src/projects/common.ts) | “连接测试”在接口有响应但答案未匹配时，不再显示空白成功，而是给出明确提示 | 避免测试通过但实际不可用，配合新的留空兜底逻辑 |
| [ai-answerer.test.ts](ocsjs/tests/ai-answerer.test.ts) | 新增推理文本、多种格式、多候选、多选答案、计算题、标点空格、兜底、纯解析用例 | 用 mock 接口和直接调用解析器两种方式覆盖新逻辑 |
| [e2e/mock-server.js](e2e/mock-server.js) | mock API 改为返回“带推理 + 干扰项 + 故选 A”的自由文本，并记录返回内容 | E2E 不再依赖干净 JSON，验证真实自由文本链路 |
| [e2e/run-e2e.js](e2e/run-e2e.js) | 期望答案从 B/3 改为 A/2；增加“提示词包含选项”“mock 返回推理文本”断言 | 验证计算题 + 自由文本解析 + 自动选择 + 自动提交 |
| [e2e/README.md](e2e/README.md) | 更新测试流程和证据说明 | 方便复现 |
| [dist/ocs.user.js](ocsjs/dist/ocs.user.js) | 重新构建并安装到测试 profile | 实际被 Chrome/ScriptCat 加载的用户脚本 |

> 说明：AI 接入底座（AI wrapper、配置 UI、请求脱敏、`@connect *`、仅 AI 模式绕过旧题库缓存等）在前一轮已完成；本轮未改配置项和页面布局，仅补充连接测试在无可用答案时的错误提示。

---

## 3. 答案解析：从“一段话”里找最终答案

支持的输入形态：

1. **JSON / 代码块 JSON**：`answers`、`answer`、`final`、`final_answer`、`correct_answer`、`result`、`candidates` 等字段。
   - 明确终态字段 `final` / `final_answer` / `correct_answer` 优先于 `answers` 候选数组。
   - 数组里同时有多个候选时，单选/判断默认取最后一个作为最终推荐；多选保留全部候选。
2. **显式最终答案表达**：
   - `最终答案：B`、`最后答案：B`、`最终选择 B`、`最终推荐 B`
   - `正确答案：B`、`正确选项为 B`、`正确的是 B`
   - `故选 B`、`应选 B`、`因此选 B`、`所以选 B`、`综上选 B`、`最后选 B`
   - `答案：B`、`结果是 B`
   - `选项 2`、`选项 B`、`第 2 个选项`
   - `\boxed{B}`、`**B**`
3. **推理文本中的最终结论**：例如  
   `先看选项：A 是 2，B 是 3。1+1=2，所以 B 不对，故选 A。`
4. **正向/否定表述**：
   - `A 错，B 对` → 识别 B 为正确项
   - `不是 A，而是 B` → 识别 B
   - `我选 B，不选 A` → 过滤“不选 A”里的 A，保留 B
   - `最终答案是 B（而不是 A）` → 只取 B
5. **兜底**：完全没有显式标记时，取最后一行的内容，再尝试标签/数值/文本匹配。

### 多候选时怎么取

- 先给候选来源打优先级：计算题结果 > JSON 终态字段 > `\boxed{}` / JSON `answers` > 显式最终答案词 > 结论词 > 一般“答案是” > “选/选项” > 最后一行。
- 同一优先级下取出现位置更靠后的（越靠近结尾越可能是最终结论）。
- 单选/判断中，一个候选里若出现多个字母（如 `B、D`），默认取最后一个；多选则保留全部。
- 否定语境过滤：`不选 A`、`不能选 A`、`排除 A` 等不会被当作推荐项。
- 多个数字同理：显式结论中的数字优先；文本中的干扰数字不参与最终推荐。

---

## 4. 选项匹配：先归一化，再按证据强度匹配

拿到候选答案后，不是直接字符串比较，而是执行：

1. **选项清洗**
   - 去掉 `A.`、`B、`、`（B）`、全角/半角标点、空格等前缀和格式差异。
   - 全角数字、全角括号、数学符号统一处理。
2. **匹配优先级**
   - 字母标签 → 选项下标（A=0，B=1…）
   - `选项 2` / `第 2 个选项` → 第 2 个选项（B）
   - 数值匹配：`正确答案:3` → 查找文本为 3 的选项；`96` 可匹配 `96.0`、`约 96`、`96 分` 等；`50%` 同时兼容 `50` 与 `0.5`
   - 选项本身是算式：例如选项 `B. 2+3` 会先求值为 5，再参与数值比较
   - 文本匹配：归一化后“精确相等 > 包含 > 相似度”
   - 判断题复用 OCS 原有的 `isJudgementOptions` / `resolveJudgement` 语义（“正确/错误/对/错”等）
3. **相似度阈值**
   - 最高分需 ≥ 0.62，且比第二名高 ≥ 0.08，才会采用最高分项；否则留空，避免“看着像”的误选。
4. **最终交给原 resolver 的格式**
   - 单选/判断：返回匹配到的选项原文（如 `A、 苹 果`）
   - 多选：返回排序后的字母列表（如 `B,D`）
   - 填空：JSON 多答案用 `#` 连接；自由文本保留模型给出的分隔形式（模型已用 `#` 分隔时可直接被 OCS 拆分）
   - 仍由 OCS 原有的选择/提交逻辑完成点击和提交，不替换原自动做题流程。

---

## 5. 计算题

- 新增安全四则运算求值器，**不使用 `eval` / `Function`**：
  - 支持 `+ - * / ^`、括号、负数、小数、全角数字/符号
  - 支持中文运算符：`乘以 / 除以 / 加上 / 减去`
- 仅在题干明确表示要计算时触发：如“计算…”“等于多少”“结果是…”“=`?”等。
  - 判断题式的 `1+1=3` 不会误判成计算题。
  - 类似日期的 `2024-12-23` 会跳过。
- 计算后查找数值相等的选项；只有**恰好一个选项能匹配**时，才采用计算结果。
- 计算题策略：
  - 纯算术题以可验证的计算结果为准，优先于模型给出的最终标签；
  - 如果计算结果匹配不到唯一选项，则回退到模型的最终答案；
  - 非计算题完全按“最终推荐”规则处理。
- 例：`2+3×4` → 14；选项 `A.20 B.14 C.12 D.10` → 选 B。
- 例：选项本身为表达式 `A.1+2 B.2+3 C.3+3`，题干结果 5 → 选 B. 2+3。

> 这是本次唯一一个有“优先级取舍”的点：计算题时计算结果优先。原因是纯算式可以通过题干直接验证，比模型标签更可靠；无法计算或结果不唯一时会自动交还给模型最终答案。

---

## 6. 兜底策略（说清楚）

- 候选生成优先级见第 3 节：计算题唯一匹配结果 > JSON 终态字段 > `\boxed{}` / JSON `answers` > 显式最终答案 > 结论词 > 一般答案词 > 最后一行。
- 候选内部的匹配顺序：字母/选项序号 → 数值 → 文本精确/包含 → 相似度最高分项。
- 只有相似度最高分 ≥ 0.62 且领先第二名 ≥ 0.08 时，才采用最高分项。
- 若以上都不成立：
  - 该题答案返回空，不参与点击选择；
  - OCS 原有流程会把它当作未作答；
  - 整卷是否提交仍由 OCS 的“完成率/提交设置/强制提交”控制，不会被本模块强制提交。
- 返回空结果时会附带可读错误：`AI 未能从返回内容中可靠匹配到页面选项，已留空（不猜选项）。`
- 设置页的“连接测试”也会检查这一点：若接口有响应但没有得到可用答案，会提示 `AI 接口已连接，但测试题未得到可用答案：...`，不再显示空白成功。
- 填空题在无可用候选时同样留空。

---

## 7. 测试情况与结果

### 7.1 Mock / 解析器测试

命令：`pnpm test:ai`  
文件：[ai-answerer.test.ts](ocsjs/tests/ai-answerer.test.ts)

结果：

- **17 次 mock 接口请求全部通过**
- **23 条解析器定向用例全部通过**
- 覆盖：
  - 单选 / 多选 / 判断 / 填空
  - JSON / 代码块 JSON / 自由文本 / 带推理过程
  - 最终答案、结论词、选项序号、数值答案
  - 多候选、JSON `final` 优先、多选多答案
  - `A 错，B 对`、`不是 A，而是 B`、`我选 B，不选 A`
  - Markdown 加粗、`\boxed{}`
  - 计算题、选项为表达式、计算结果优先
  - 选项标点/空格容错
  - 匹配不上留空、最高分文本兜底
  - HTTP 401 错误路径

构建时内置 resolver 回归：**256 通过 / 0 失败**。

### 7.2 真实浏览器 E2E

环境：

- Chrome for Testing `137.0.7151.55`
- ScriptCat `1.5.1`（实际安装扩展）
- OCS 用户脚本 `v5.11.0`（实际安装到 ScriptCat）
- 本地 mock OpenAI 接口：`fake-key` / `mock-model`，**未调用真实模型**
- 模拟超星章节测验页面

Mock API 返回：

```text
先看选项：A 是 2，B 是 3。1+1=2，所以 B 不对，故选 A。
```

E2E 结果（[result.json](e2e/artifacts/result.json) 关键摘录）：

```json
{
  "finalState": {
    "selected": ["2"],
    "submitted": true,
    "confirmed": true,
    "iframeInputs": [
      { "value": "A", "checked": true },
      { "value": "B", "checked": false }
    ]
  },
  "apiRequests": [
    {
      "authorization": "Bearer fake-key",
      "model": "mock-model",
      "responseContent": "先看选项：A 是 2，B 是 3。1+1=2，所以 B 不对，故选 A。"
    }
  ],
  "assertions": {
    "selectedCorrectOption": true,
    "radioAChecked": true,
    "submitted": true,
    "confirmed": true,
    "apiCalledWithFakeKey": true,
    "apiCalledWithMockModel": true,
    "apiPromptContainsQuestion": true,
    "apiPromptContainsOptions": true,
    "apiReturnedReasoningText": true
  }
}
```

9 项断言全部为 `true`：

- `selectedCorrectOption`：选中文本 2
- `radioAChecked`：A 选项被勾选
- `submitted` / `confirmed`：调用 `btnBlueSubmit()` / `submitCheckTimes()`
- `apiCalledWithFakeKey` / `apiCalledWithMockModel`
- `apiPromptContainsQuestion` / `apiPromptContainsOptions`
- `apiReturnedReasoningText`：确认 mock 返回的是推理文本而非 JSON

证据：

- 设置页：[01-ai-settings.png](e2e/artifacts/01-ai-settings.png)
- 自由文本解析并选中 2：[03-answer-selected.png](e2e/artifacts/03-answer-selected.png)
- 提交/确认完成：[04-submitted.png](e2e/artifacts/04-submitted.png)
- 完整结果：[result.json](e2e/artifacts/result.json)

---

## 8. 已知边界与注意事项

- 计算器只做四则运算/乘方与括号，不支持解方程、几何、单位换算、应用题建模等；这类题继续以模型最终答案为准。
- 答案是“长段落且没有任何最终答案标记”的极端情况，仍可能匹配失败并留空；建议模型按提示词输出 JSON 或“最终答案：X”。
- “选项 2”按**第 2 个选项**解释；“正确答案:3”按**选项文本数值 3**匹配。两者含义不同，已在测试中区分。
- 真实平台页面结构若发生变化，仍需依赖 OCS 原有各平台 resolver 的适配；本次增强的是 AI 返回内容到选项的映射稳定性。
- E2E 使用的是复刻超星章节测验 DOM 的模拟页面，不等同于对线上超星当前版本的兼容性验证。
- 控制台仍会出现 OCS 后台同步/更新模块的 `GM_xmlhttpRequest` 非阻塞错误；答题链路、选择、提交均正常。
- 调试中曾有一次测试浏览器页面在启动阶段被关闭，重跑后通过；产品侧链路未复现异常。

---

## 9. 复现方式

```powershell
# 1. 解析器 / mock 接口测试
cd F:\workspace\ocsjs-research\ocsjs
pnpm test:ai

# 2. 构建用户脚本（本机使用 Node 18 + pnpm 10）
$env:BUILD_PATH = '../dist'
$env:VITE_BUILD_PATH = '../../dist'
pnpm build

# 3. 重建干净 profile 并安装新 userscript
cd F:\workspace\ocsjs-research\e2e
$env:NODE_PATH = 'F:\workspace\ocsjs-research\ocs-desktop\packages\app\node_modules'
node setup-profile.js

# 4. 运行 E2E
node run-e2e.js
```

更详细的 E2E 说明见 [e2e/README.md](e2e/README.md)。

---

## 10. 后续如果还要加强

1. 把“相似度阈值 0.62 / 领先 0.08”做成可配置，便于按科目调整。
2. 针对多空填空题增加更完整的 `#` 分隔和空数校验。
3. 对“多选题目中模型只给出部分答案”的情况，可按选项集合与题干语义做二次校验。
4. 在真实超星页面上做一轮回归，观察真实选项 DOM 与解析器的兼容性。

---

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


---

**结论：这一轮改动已把“模型返回不干净”这一风险从“直接失败/误选”降低为“可解释、可兜底、可复现”的稳定流程，并已通过 mock 单测、构建回归和真实浏览器 E2E。**
- 一键部署另补上了“最后一公里”：把安装、导入、打开设置压缩成一次双击。
