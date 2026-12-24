OCS Desktop 一键修补程序 3.14.1-ai.1
=====================================

用途：把【本机已经安装好的 OCS Desktop】原地修补成当前 3.14.1-ai.1 安装包的样子。
不是重新安装，不是浏览器用户脚本修复，也不需要运行安装包。

怎么用
------
1. 双击「一键修补OCS.cmd」。
2. 程序会自动查找已安装的 OCS Desktop（默认安装位置 / 注册表 / 正在运行的进程）。
3. 如果 OCS Desktop 正在运行，程序会 3 秒后自动关闭它（不会关闭浏览器窗口）；
   请先保存工作。然后自动备份、修补、校验并启动。
4. 看到「修补成功」即可。

它会做什么
----------
- 校验 payload 完整性（30 个文件，SHA256）。
- 备份当前安装目录到：
  %LOCALAPPDATA%\OCS Desktop Patch\backups\<时间>-<旧版本>\
- 用目标包文件覆盖安装目录，并校验修补后文件哈希与版本号完全一致。
- 更新 Windows「应用和功能」卸载登记信息为 OCS Desktop 3.14.1-ai.1。
- 不动用户数据：%APPDATA%\OCS Desktop 下的配置、浏览器 profiles、AI 配置、脚本配置全部保留。
- 成功后自动启动修补后的 OCS Desktop。

安装位置特殊 / 装在 Program Files
---------------------------------
- 默认安装（%LOCALAPPDATA%\Programs\OCS Desktop）直接双击即可。
- 若安装在 Program Files 等需要管理员权限的位置：右键「一键修补OCS.cmd」→ 以管理员身份运行。
- 若装在自定义目录：把该目录拖到「一键修补OCS.cmd」上，或运行：
  powershell -ExecutionPolicy Bypass -File patch-ocs.ps1 -InstallDir "D:\Apps\OCS Desktop"

失败与回滚
----------
- 备份目录保留在 %LOCALAPPDATA%\OCS Desktop Patch\backups\ 下，不会自动删除。
- 修补/校验失败时程序会自动从本次备份回滚。
- 日志在 %LOCALAPPDATA%\OCS Desktop Patch\logs\。
- 如果连续失败，可把备份目录内容复制回安装目录，或重新运行本修补程序。

这是修补，不是全新安装
----------------------
程序只接受「已经安装好的 OCS Desktop」；没有找到安装时会提示并退出，不会变成安装器。

技术说明
--------
- 目标版本：3.14.1-ai.1（与桌面交付包 / ocs-3.14.1-ai.1-setup-win-x64.exe 内的应用文件一致）。
- 修补后：新增 AI 答题页（全局默认 + 每内置浏览器独立 AI）、内置 AI 版 OCS 5.11.1-ai.1、
  自动更新永久禁用（灰色开关 + 说明）。AI 配置仍保留用户原有设置，不覆盖。
- payload 文件来自 3.14.1-ai.1 安装后的应用目录；payload-manifest.json 记录逐文件 SHA256。
