/**
 * 一键部署专用 ScriptCat 定制：
 * 命令行加载的未打包扩展每次启动都会触发 runtime.onInstalled("install")，
 * ScriptCat 会因此打开 docs.scriptcat.org 的安装完成页。这里只禁用这一处自动打开，
 * 其他逻辑原样保留。配合 manifest key 固定扩展 ID，即可让 profile 跨路径使用。
 */
const fs = require('fs');
const path = require('path');

const file = path.resolve(__dirname, '..', 'one-click', 'extensions', 'scriptcat-1.5.1', 'src', 'service_worker.js');
const source = fs.readFileSync(file, 'utf8');
const needle = 'chrome.tabs.create({url:`${eC}${lH}/docs/use/install_comple`})';
const count = source.split(needle).length - 1;
if (count !== 1) {
  console.error(`expected exactly one install_complete opener, found ${count}`);
  process.exit(1);
}
const patched = source.replace(needle, 'void 0');
fs.writeFileSync(file, patched);
console.log('patched ScriptCat install_complete auto-open; bytes', source.length, '->', patched.length);
