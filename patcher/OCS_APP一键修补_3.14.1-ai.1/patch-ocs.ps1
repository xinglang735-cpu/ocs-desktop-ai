[CmdletBinding()]
param(
	[string]$InstallDir = '',
	[switch]$NoLaunch,
	[switch]$NoPause,
	[switch]$NoBackup,
	[switch]$ForceClose
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$TargetVersion = '3.14.1-ai.1'
$AppExeName = 'OCS Desktop.exe'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PayloadDir = Join-Path $ScriptDir 'payload'
$ManifestPath = Join-Path $ScriptDir 'payload-manifest.json'
$PatchRoot = Join-Path $env:LOCALAPPDATA 'OCS Desktop Patch'
$LogDir = Join-Path $PatchRoot 'logs'
$BackupRoot = Join-Path $PatchRoot 'backups'
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile = Join-Path $LogDir ("patch-$Stamp.log")
$script:LogLines = New-Object System.Collections.Generic.List[string]
$script:LaunchedOk = $false

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Write-Log {
	param([string]$Message, [string]$Color = 'Gray')
	$line = "[$(Get-Date -Format 'HH:mm:ss')] $Message"
	$script:LogLines.Add($line)
	Write-Host $Message -ForegroundColor $Color
}

function Save-Log {
	try {
		$script:LogLines | Set-Content -LiteralPath $LogFile -Encoding UTF8
	} catch {}
}

function Finish {
	param([int]$Code = 0)
	Save-Log
	# 成功后若已自动启动软件，窗口稍等即自动关闭（一键体验，不抢焦点）；
	# 失败/未启动时暂停，方便查看原因。
	if (-not $NoPause -and -not $script:LaunchedOk) {
		Write-Host ''
		try {
			[void](Read-Host '按回车键关闭窗口')
		} catch {}
	}
	exit $Code
}

function Fail {
	param([string]$Message)
	Write-Log "错误：$Message" 'Red'
	Save-Log
	Write-Host ''
	if (-not $NoPause) {
		try {
			[void](Read-Host '修补未完成，按回车键关闭窗口')
		} catch {}
	}
	exit 1
}

function Get-Sha256 {
	param([string]$Path)
	return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Test-AppDir {
	param([string]$Dir)
	if (-not $Dir) { return $false }
	try {
		return (Test-Path -LiteralPath (Join-Path $Dir $AppExeName)) -and (Test-Path -LiteralPath (Join-Path $Dir 'resources\app.asar'))
	} catch {
		return $false
	}
}

function Get-UninstallerDirFromString {
	param([string]$Text)
	if (-not $Text) { return '' }
	$value = $Text.Trim()
	if ($value.StartsWith('"')) {
		$end = $value.IndexOf('"', 1)
		if ($end -gt 1) { $value = $value.Substring(1, $end - 1) }
	} else {
		$value = ($value -split ' ')[0]
	}
	$value = $value -replace ',\d+$', ''
	if ($value -match '\.exe$') {
		return (Split-Path -Parent $value)
	}
	return ''
}

function Find-InstallDir {
	$candidates = New-Object System.Collections.Generic.List[string]
	function Add-Candidate {
		param([string]$Path)
		if (-not $Path) { return }
		$p = $Path.Trim().Trim('"')
		if (-not $p) { return }
		try {
			$full = [System.IO.Path]::GetFullPath($p).TrimEnd('\')
		} catch { return }
		if (-not ($candidates -contains $full)) { $candidates.Add($full) }
	}

	if ($InstallDir) {
		Add-Candidate $InstallDir
	} else {
		# 1) 正在运行的 OCS Desktop（最准确的本机已安装位置）
		try {
			Get-CimInstance Win32_Process -Filter "Name = 'OCS Desktop.exe'" -ErrorAction SilentlyContinue | ForEach-Object {
				if ($_.ExecutablePath) { Add-Candidate (Split-Path -Parent $_.ExecutablePath) }
			}
		} catch {}

		# 2) Windows 卸载登记项（HKCU / HKLM）
		$uninstallRoots = @(
			'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
			'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
			'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
		)
		foreach ($root in $uninstallRoots) {
			try {
				Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue | ForEach-Object {
					$props = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue
					if (-not $props) { return }
					$match = ($props.DisplayName -like '*OCS Desktop*') -or ($props.UninstallString -like '*OCS Desktop*') -or ($props.DisplayIcon -like '*OCS Desktop*')
					if ($match) {
						if ($props.InstallLocation) { Add-Candidate $props.InstallLocation }
						foreach ($s in @($props.UninstallString, $props.QuietUninstallString, $props.DisplayIcon)) {
							$dir = Get-UninstallerDirFromString $s
							if ($dir) { Add-Candidate $dir }
						}
					}
				}
			} catch {}
		}

		# 3) 默认安装位置
		Add-Candidate (Join-Path $env:LOCALAPPDATA 'Programs\OCS Desktop')
		Add-Candidate (Join-Path $env:ProgramFiles 'OCS Desktop')
		if (${env:ProgramFiles(x86)}) { Add-Candidate (Join-Path ${env:ProgramFiles(x86)} 'OCS Desktop') }
	}

	$valid = @()
	foreach ($c in $candidates) {
		if (Test-AppDir $c) { $valid += $c }
	}
	if ($valid.Count -eq 0) {
		$msg = @(
			'没有在常见位置找到已安装的 OCS Desktop。',
			'本程序只修补已安装的应用，不负责全新安装。',
			'请确认已安装 OCS Desktop；如果装在自定义目录，可把安装目录作为参数传给本程序：',
			'  powershell -ExecutionPolicy Bypass -File patch-ocs.ps1 -InstallDir "D:\Apps\OCS Desktop"',
			'或直接把 OCS Desktop 安装目录拖到「一键修补OCS.cmd」上。'
		) -join "`n"
		Fail $msg
	}
	if ($valid.Count -gt 1) {
		Write-Log '发现多个 OCS Desktop 安装位置，将修补列表中的第一个：' 'Yellow'
		foreach ($v in $valid) { Write-Log "  - $v" 'Yellow' }
	}
	return $valid[0]
}

function Stop-InstalledApp {
	param([string]$Dir)
	$exe = [System.IO.Path]::GetFullPath((Join-Path $Dir $AppExeName))
	$running = @(Get-CimInstance Win32_Process -Filter "Name = 'OCS Desktop.exe'" -ErrorAction SilentlyContinue | Where-Object {
		$_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq $exe)
	})
	if ($running.Count -eq 0) { return }

	Write-Log "检测到 OCS Desktop 正在运行（PID: $(($running | ForEach-Object { $_.ProcessId }) -join ', ')）。" 'Yellow'
	Write-Log '修补前需要关闭软件；不会关闭你已经打开的浏览器窗口。3 秒后自动关闭 OCS Desktop（按 Ctrl+C 可取消）...' 'Yellow'
	Start-Sleep -Seconds 3

	foreach ($item in $running) {
		try {
			$p = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
			if ($p) { $p.CloseMainWindow() | Out-Null }
		} catch {}
	}
	Start-Sleep -Seconds 2

	$remaining = @(Get-CimInstance Win32_Process -Filter "Name = 'OCS Desktop.exe'" -ErrorAction SilentlyContinue | Where-Object {
		$_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq $exe)
	})
	foreach ($item in $remaining) {
		try { Stop-Process -Id $item.ProcessId -Force -ErrorAction SilentlyContinue } catch {}
	}
	$deadline = (Get-Date).AddSeconds(10)
	do {
		Start-Sleep -Milliseconds 500
		$still = @(Get-CimInstance Win32_Process -Filter "Name = 'OCS Desktop.exe'" -ErrorAction SilentlyContinue | Where-Object {
			$_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq $exe)
		})
	} while ($still.Count -gt 0 -and (Get-Date) -lt $deadline)
	if ($still.Count -gt 0) {
		Fail 'OCS Desktop 仍在运行，无法替换应用文件。请手动关闭 OCS Desktop 后重试。'
	}
	Write-Log 'OCS Desktop 已关闭。' 'Green'
}

try {
	Write-Host ''
	Write-Host '============================================================' -ForegroundColor Cyan
	Write-Host '  OCS Desktop 一键修补程序' -ForegroundColor Cyan
	Write-Host '  目标：把本机已安装的 OCS Desktop 修补为 3.14.1-ai.1' -ForegroundColor Cyan
	Write-Host '  （只修补已安装的应用本体，不重新安装，不动用户数据）' -ForegroundColor Cyan
	Write-Host '============================================================' -ForegroundColor Cyan
	Write-Host ''

	# ---------- 1. 校验修补包 ----------
	Write-Log '[1/7] 校验修补包完整性...'
	if (-not (Test-Path -LiteralPath $ManifestPath)) { Fail "修补包缺少清单文件：$ManifestPath" }
	if (-not (Test-Path -LiteralPath $PayloadDir)) { Fail "修补包缺少 payload 目录：$PayloadDir" }
	$manifest = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
	if (-not $manifest -or -not $manifest.files) { Fail '修补包清单格式不正确。' }
	if ($manifest.targetVersion -ne $TargetVersion) { Fail "修补包版本为 $($manifest.targetVersion)，与本程序目标 $TargetVersion 不一致。" }

	$payloadFiles = @($manifest.files)
	foreach ($item in $payloadFiles) {
		$file = Join-Path $PayloadDir ($item.path -replace '/', '\')
		if (-not (Test-Path -LiteralPath $file)) { Fail "修补包缺少文件：$($item.path)" }
		$fi = Get-Item -LiteralPath $file
		if ($fi.Length -ne [int64]$item.size) { Fail "修补包文件大小不符：$($item.path)" }
		if ((Get-Sha256 $file) -ne $item.sha256) { Fail "修补包文件校验失败：$($item.path)" }
	}
	Write-Log "      修补包完整，共 $($payloadFiles.Count) 个文件。" 'Green'

	# ---------- 2. 定位已安装的 OCS Desktop ----------
	Write-Log '[2/7] 查找本机已安装的 OCS Desktop...'
	$targetDir = Find-InstallDir
	$targetExe = Join-Path $targetDir $AppExeName
	$oldVersion = ''
	try { $oldVersion = (Get-Item -LiteralPath $targetExe).VersionInfo.FileVersion } catch {}
	if (-not $oldVersion) { $oldVersion = '未知版本' }
	Write-Log "      安装目录：$targetDir"
	Write-Log "      当前版本：$oldVersion"
	Write-Log "      目标版本：$TargetVersion"

	# 写权限检查（Program Files 等需要管理员）
	try {
		$probe = Join-Path $targetDir '.ocs-patch-write-test.tmp'
		Set-Content -LiteralPath $probe -Value 'x' -ErrorAction Stop
		Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
	} catch {
		Fail "没有写入安装目录的权限。请右键以管理员身份运行本程序，或把 OCS Desktop 安装到用户目录后再修补。`n详细：$($_.Exception.Message)"
	}

	# ---------- 3. 关闭正在运行的软件 ----------
	Write-Log '[3/7] 检查并关闭正在运行的 OCS Desktop...'
	Stop-InstalledApp $targetDir

	# ---------- 4. 备份现有安装 ----------
	$backupDir = ''
	if ($NoBackup) {
		Write-Log '[4/7] 已跳过备份（-NoBackup）。' 'Yellow'
	} else {
		Write-Log '[4/7] 备份现有安装（用于失败时回滚 / 手工恢复）...'
		New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
		$backupDir = Join-Path $BackupRoot ("$Stamp-$oldVersion")
		if (Test-Path -LiteralPath $backupDir) { $backupDir = $backupDir + '-1' }
		robocopy $targetDir $backupDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
		$rc = $LASTEXITCODE
		if ($rc -ge 8) { Fail "备份失败（robocopy 退出码 $rc）。未修改现有安装。" }
		Write-Log "      已备份到：$backupDir" 'Green'
	}

	# ---------- 5. 覆盖 / 修补应用文件 ----------
	Write-Log '[5/7] 正在修补应用文件（约 363 MB）...'
	$rollbackReady = ($backupDir -and (Test-Path -LiteralPath $backupDir))
	try {
		robocopy $PayloadDir $targetDir /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
		$rc = $LASTEXITCODE
		if ($rc -ge 8) { throw "复制应用文件失败（robocopy 退出码 $rc）" }

		Write-Log '      校验修补后的文件...'
		foreach ($item in $payloadFiles) {
			$file = Join-Path $targetDir ($item.path -replace '/', '\')
			if (-not (Test-Path -LiteralPath $file)) { throw "修补后缺少文件：$($item.path)" }
			$fi = Get-Item -LiteralPath $file
			if ($fi.Length -ne [int64]$item.size) { throw "修补后文件大小不符：$($item.path)" }
			if ((Get-Sha256 $file) -ne $item.sha256) { throw "修补后文件校验失败：$($item.path)" }
		}
		$newVersion = (Get-Item -LiteralPath $targetExe).VersionInfo.FileVersion
		if ($newVersion -ne $TargetVersion) { throw "修补后版本号不是 $TargetVersion（实际：$newVersion）" }
		Write-Log "      应用文件已与 $TargetVersion 修补包一致（$($payloadFiles.Count) 个文件校验通过）。" 'Green'
	} catch {
		Write-Log "修补失败：$($_.Exception.Message)" 'Red'
		if ($rollbackReady) {
			Write-Log '正在从备份回滚...' 'Yellow'
			robocopy $backupDir $targetDir /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
			Write-Log '已回滚到修补前状态。' 'Yellow'
		}
		throw
	}

	# ---------- 6. 更新卸载登记信息 ----------
	Write-Log '[6/7] 更新 Windows 卸载登记信息...'
	$regUpdated = 0
	$uninstallRoots = @(
		'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
		'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
		'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
	)
	$newUninstaller = Join-Path $targetDir 'Uninstall OCS Desktop.exe'
	foreach ($root in $uninstallRoots) {
		try {
			Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue | ForEach-Object {
				$props = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue
				if (-not $props) { return }
				if ($props.DisplayName -notlike '*OCS Desktop*') { return }
				$regDir = Get-UninstallerDirFromString $props.UninstallString
				if (-not $regDir) { return }
				if ([System.IO.Path]::GetFullPath($regDir).TrimEnd('\') -ine [System.IO.Path]::GetFullPath($targetDir).TrimEnd('\')) { return }
				try {
					Set-ItemProperty -LiteralPath $_.PSPath -Name 'DisplayName' -Value "OCS Desktop $TargetVersion"
					Set-ItemProperty -LiteralPath $_.PSPath -Name 'DisplayVersion' -Value $TargetVersion
					Set-ItemProperty -LiteralPath $_.PSPath -Name 'InstallLocation' -Value $targetDir
					Set-ItemProperty -LiteralPath $_.PSPath -Name 'DisplayIcon' -Value "$targetExe,0"
					if (Test-Path -LiteralPath $newUninstaller) {
						Set-ItemProperty -LiteralPath $_.PSPath -Name 'UninstallString' -Value "`"$newUninstaller`" /currentuser"
						Set-ItemProperty -LiteralPath $_.PSPath -Name 'QuietUninstallString' -Value "`"$newUninstaller`" /currentuser /S"
					}
					$regUpdated++
				} catch {}
			}
		} catch {}
	}
	if ($regUpdated -gt 0) {
		Write-Log "      已更新 $regUpdated 个卸载登记项（显示版本 $TargetVersion）。" 'Green'
	} else {
		Write-Log '      未找到与安装目录匹配的卸载登记项，已跳过（不影响运行）。' 'Yellow'
	}

	# ---------- 7. 完成 ----------
	Write-Log '[7/7] 修补完成。' 'Green'
	Write-Host ''
	Write-Host '------------------------------------------------------------' -ForegroundColor Green
	Write-Host "  修补成功：$oldVersion  ->  $TargetVersion" -ForegroundColor Green
	Write-Host "  安装目录：$targetDir"
	if ($backupDir) { Write-Host "  旧版本备份：$backupDir" }
	Write-Host "  日志：$LogFile"
	Write-Host '  用户数据（浏览器、AI 配置、脚本配置）未改动。'
	Write-Host '------------------------------------------------------------' -ForegroundColor Green
	Write-Host ''

	$summary = [ordered]@{
		success = $true
		oldVersion = $oldVersion
		newVersion = $TargetVersion
		installDir = $targetDir
		backupDir = $backupDir
		logFile = $LogFile
		patchedAt = (Get-Date).ToString('o')
		userDataTouched = $false
	}
	try {
		$summary | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $PatchRoot 'last-patch.json') -Encoding UTF8
	} catch {}

	if (-not $NoLaunch) {
		try {
			# 某些自动化/终端环境会设置 ELECTRON_RUN_AS_NODE=1；正常桌面双击不会。
			# 启动前清掉它，避免 Electron 被当成纯 Node 运行而立刻退出。
			Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
			Start-Process -FilePath $targetExe -WorkingDirectory $targetDir | Out-Null
			Start-Sleep -Milliseconds 1200
			$started = @(Get-CimInstance Win32_Process -Filter "Name = 'OCS Desktop.exe'" -ErrorAction SilentlyContinue | Where-Object {
				$_.ExecutablePath -and ([System.IO.Path]::GetFullPath($_.ExecutablePath) -ieq [System.IO.Path]::GetFullPath($targetExe))
			})
			if ($started.Count -gt 0) {
				Write-Log '已启动修补后的 OCS Desktop。' 'Green'
				$script:LaunchedOk = $true
			} else {
				Write-Log '修补已完成，但自动启动后未检测到进程；请手动双击桌面上的 OCS Desktop 快捷方式。' 'Yellow'
			}
		} catch {
			Write-Log "修补已完成，但自动启动失败：$($_.Exception.Message)" 'Yellow'
		}
	}

	Finish 0
} catch {
	Write-Host ''
	Write-Log "修补未完成：$($_.Exception.Message)" 'Red'
	Save-Log
	if (-not $NoPause) {
		Write-Host ''
		try { [void](Read-Host '按回车键关闭窗口') } catch {}
	}
	exit 1
}
