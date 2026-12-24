const fs = require('fs');
const path = require('path');

const section = fs.readFileSync(path.join(__dirname, 'one-click-section-cn.md'), 'utf8');
const files = [
  path.resolve(__dirname, '..', 'delivery', 'OCS网课助手_AI答题版_v5.11.0_20261223', '修改汇总_给星星狼.md'),
  path.resolve(__dirname, '..', 'delivery', 'OCS_AI_Answerer_v5.11.0_20261223', 'AI_ANSWERER_CHANGES.md')
];
const intro =
  '配置入口和前端交互不变，仍然是 OCS「通用 → 全局设置 → AI 答题」中的 **Base URL / API Key / 模型名**；本次加强的是后端解析与匹配链路。';
const note =
  '\n\n> **2026-12-23 追加：** 新增「一键部署」程序（双击启动器即可完成环境准备并打开 AI 设置页）。实现、测试与限制见第 11 节；详细技术记录见 [一键部署_OCS_AI答题器/一键部署_实现与测试说明.md](一键部署_OCS_AI答题器/一键部署_实现与测试说明.md)。';
const e2eBullet =
  '- 真实浏览器 E2E：**Chrome for Testing + ScriptCat + 实际安装的 `ocs.user.js`**，9 项断言全部通过。';
const e2eBulletNew =
  '- 真实浏览器 E2E：**Chrome for Testing + ScriptCat + 实际安装的 `ocs.user.js`**，9 项断言全部通过（2026-12-23 最终构建已重跑）。\n- 一键部署：双击启动器即可使用内置 ScriptCat + OCS 的独立 Edge，自动打开 AI 设置页；Edge 159 冷启动、中文/空格路径、隐私清理均验证通过。';

for (const file of files) {
  let text = fs.readFileSync(file, 'utf8');
  if (text.includes('## 11. 一键部署')) {
    console.log('already updated:', file);
    continue;
  }
  text = text.replace(intro, intro + note);
  text = text.replace(e2eBullet, e2eBulletNew);
  const idx = text.lastIndexOf('**结论：');
  if (idx < 0) throw new Error('conclusion not found: ' + file);
  text = text.slice(0, idx) + section + '\n---\n\n' + text.slice(idx);
  text = text.trimEnd() + '\n- 一键部署另补上了“最后一公里”：把安装、导入、打开设置压缩成一次双击。\n';
  fs.writeFileSync(file, text, 'utf8');
  console.log('updated:', file);
}
