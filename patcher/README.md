# 一键修补程序（脚本与清单）

本目录是「OCS APP 一键修补 3.14.1-ai.1」的**脚本、清单与测试记录**部分。

- `OCS_APP一键修补_3.14.1-ai.1/patch-ocs.ps1` — 修补主程序
- `OCS_APP一键修补_3.14.1-ai.1/一键修补OCS.cmd` — 双击入口
- `OCS_APP一键修补_3.14.1-ai.1/payload-manifest.json` — 全部 30 个目标文件的 SHA-256 / 大小清单
- `OCS_APP一键修补_3.14.1-ai.1/README_先读我.txt` — 原交付包说明
- `OCS_APP一键修补_3.14.1-ai.1/修补说明与测试记录.md` — 原理、安全措施与实测记录
- `OCS_APP一键修补_3.14.1-ai.1/evidence/` — 实测日志与截图

## 为什么没有 `payload/`

`payload/` 是修补用的 30 个目标文件（约 363 MB，含 `OCS Desktop.exe`、`app.asar` 等），超过 GitHub 普通仓库适合承载的体积，**未纳入本仓库**。  
`payload-manifest.json` 保留了每个文件的路径、大小与 SHA-256；拿到安装包或原交付 zip 后可以据此校验 / 组装 `payload/`。

如本仓库的 Releases 提供了 `OCS_APP一键修补_3.14.1-ai.1.zip`，解压后即包含完整 `payload/`，可直接双击 `一键修补OCS.cmd` 使用。
否则，可先把安装包 `ocs-3.14.1-ai.1-setup-win-x64.exe` 安装到本机（或从原交付目录复制 `payload/`），再运行本目录的脚本。

## 修补脚本做什么

1. 校验 `payload/` 内 30 个文件的 SHA-256；
2. 自动查找本机已安装的 OCS Desktop（进程 / 注册表 / 默认路径）；
3. 如正在运行，倒计时 3 秒后自动关闭 OCS Desktop（不关浏览器窗口）；
4. 将当前安装目录备份到 `%LOCALAPPDATA%\OCS Desktop Patch\backups\<时间>-<旧版本>`；
5. `robocopy payload install /MIR` 原地覆盖，逐文件校验，失败自动回滚；
6. 更新 HKCU 卸载登记为 `OCS Desktop 3.14.1-ai.1`；
7. 成功后自动启动 APP。

支持 `-InstallDir`；安装到 Program Files 时需管理员权限。详见 `OCS_APP一键修补_3.14.1-ai.1/README_先读我.txt` 与 `修补说明与测试记录.md`。
