#Requires -Version 7.0
# ==============================================================================
#  以 SYSTEM 身份删除 Defender 的禁用标志（提权编排）
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\del-defender-flags.ps1
#
#  为什么需要 SYSTEM
#  ------------------------------------------
#  HKLM\SOFTWARE\Microsoft\Windows Defender 的 ACL 是 Defender 自我保护的：
#      O:SY  (A;;KA;;;SY)   SYSTEM  完全控制
#            (A;;KR;;;BA)   Administrators 仅读取
#  所以连管理员 + 取得所有权都被拒，必须用 SYSTEM 身份写入。
#
#  做法
#  ------------------------------------------
#    1. 生成内层脚本
#    2. 注册以 NT AUTHORITY\SYSTEM 身份运行的计划任务
#    3. 启动任务、等待完成
#    4. 读取内层日志
#    5. 注销任务、删除内层脚本
# ==============================================================================

$ErrorActionPreference = 'Continue'
$logDir   = 'D:\Backups'
$outerLog = Join-Path $logDir 'del-defender-flags-outer.log'
$innerLog = Join-Path $logDir 'del-defender-flags.log'
$inner    = Join-Path $logDir '_dsh_del_flags_inner.ps1'
$taskName = 'DSH-FixDefenderFlags'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $outerLog -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 以 SYSTEM 删除 Defender 禁用标志 ====================" | Set-Content -LiteralPath $outerLog -Encoding UTF8

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Host "==================== 以 SYSTEM 删除 Defender 禁用标志 ====================" -ForegroundColor Cyan
W ("管理员: " + $isAdmin)
if (-not $isAdmin) { W "❌ 需管理员权限"; exit 1 }

# ---------------------------------------------------------------- 1. 内层脚本
Sec "1. 生成内层脚本"
$innerBody = @'
$log = 'D:\Backups\del-defender-flags.log'
function L($m) { Write-Host $m; $m | Add-Content -LiteralPath $log -Encoding UTF8 }
"===== SYSTEM 身份修复 =====" | Set-Content -LiteralPath $log -Encoding UTF8
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
L ("当前身份: " + $id.Name)
L ("IsSystem: " + $id.IsSystem)

$key = 'HKLM:\SOFTWARE\Microsoft\Windows Defender'

foreach ($n in @('DisableAntiSpyware','DisableAntiVirus')) {
    $before = (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n
    L ($n + ": 删除前 = " + $(if ($null -eq $before) { '(未设置)' } else { $before }))
    if ($null -eq $before) { L "  已不存在，跳过"; continue }

    $ok = $false

    # 方法 1: PowerShell cmdlet
    try {
        Remove-ItemProperty -Path $key -Name $n -ErrorAction Stop
        if ($null -eq (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n) {
            L "  [OK] cmdlet"
            $ok = $true
        }
    } catch { L ("  cmdlet 失败: " + $_.Exception.Message) }

    # 方法 2: .NET RegistryKey
    if (-not $ok) {
        try {
            $rk = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Microsoft\Windows Defender', $true)
            if ($rk) {
                $rk.DeleteValue($n, $false)
                $rk.Close()
                if ($null -eq (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n) {
                    L "  [OK] .NET RegistryKey"
                    $ok = $true
                }
            } else { L "  .NET: OpenSubKey 返回 null" }
        } catch { L ("  .NET 失败: " + $_.Exception.Message) }
    }

    # 方法 3: reg.exe
    if (-not $ok) {
        $o = & reg.exe delete "HKLM\SOFTWARE\Microsoft\Windows Defender" /v $n /f 2>&1
        L ("  reg.exe: " + (($o | Out-String).Trim()))
        if ($null -eq (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n) { $ok = $true }
    }

    $after = (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n
    L ("  结果: " + $(if ($null -eq $after) { '已删除 ✓' } else { '仍存在 = ' + $after }))
}

# 检查是否还有其它会禁用 Defender 的策略
L ""
L "附加策略检查:"
foreach ($p in @(
    'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender',
    'HKLM:\SOFTWARE\Microsoft\Windows Defender\Policy Manager'
)) {
    if (Test-Path $p) {
        L ("  " + $p + " 存在")
        $props = Get-ItemProperty $p -ErrorAction SilentlyContinue
        $props.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
            L ("    " + $_.Name + " = " + $_.Value)
        }
    } else {
        L ("  " + $p + " 不存在")
    }
}

# 启动 WinDefend
L ""
L "启动 WinDefend:"
$svcBefore = (Get-Service WinDefend -ErrorAction SilentlyContinue).Status
L ("  启动前: " + $svcBefore)
$null = & sc.exe start WinDefend 2>&1
for ($i = 1; $i -le 20; $i++) {
    Start-Sleep -Seconds 2
    if ((Get-Service WinDefend -ErrorAction SilentlyContinue).Status -eq 'Running') { break }
}
Start-Sleep -Seconds 10
$svcAfter = (Get-Service WinDefend -ErrorAction SilentlyContinue).Status
L ("  启动后: " + $svcAfter)

$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
if ($mp) {
    L ("  反病毒启用 : " + $mp.AntivirusEnabled)
    L ("  实时保护   : " + $mp.RealTimeProtectionEnabled)
    L ("  运行模式   : " + $mp.AMRunningMode)
    L ("  引擎版本   : " + $mp.AMEngineVersion)
    L ("  签名版本   : " + $mp.AntivirusSignatureVersion)
    L ("  篡改防护   : " + $mp.IsTamperProtected)
} else {
    L "  Get-MpComputerStatus 失败"
}

L "DONE"
'@

[System.IO.File]::WriteAllText($inner, $innerBody, (New-Object System.Text.UTF8Encoding($false)))
W ("已写入: " + $inner)
Remove-Item $innerLog -Force -ErrorAction SilentlyContinue

# ---------------------------------------------------------------- 2. 注册任务
Sec "2. 注册 SYSTEM 计划任务"
try {
    $action = New-ScheduledTaskAction -Execute 'pwsh.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -File "' + $inner + '"')
    $principal = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -StartWhenAvailable
    Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Settings $settings -Force -ErrorAction Stop | Out-Null
    W "[OK] 任务已注册（SYSTEM / RunLevel Highest）"
} catch {
    W ("[失败] 注册任务: " + $_.Exception.Message)
    exit 1
}

# ---------------------------------------------------------------- 3. 执行
Sec "3. 启动任务并等待"
try {
    Start-ScheduledTask -TaskName $taskName -ErrorAction Stop
    W "任务已启动"
} catch {
    W ("[失败] 启动任务: " + $_.Exception.Message)
}

$done = $false
for ($i = 1; $i -le 60; $i++) {
    Start-Sleep -Seconds 3
    if (Test-Path $innerLog) {
        $content = Get-Content -LiteralPath $innerLog -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        if ($content -and $content -match 'DONE') { $done = $true; break }
    }
    if ($i % 10 -eq 0) { Write-Host ("    等待中... " + ($i * 3) + " 秒") -ForegroundColor DarkGray }
}
W ("执行完成: " + $done)

# ---------------------------------------------------------------- 4. 读日志
Sec "4. 内层执行日志"
if (Test-Path $innerLog) {
    Get-Content -LiteralPath $innerLog -Encoding UTF8 | ForEach-Object {
        Write-Host ("  " + $_) 
        $_ | Add-Content -LiteralPath $outerLog -Encoding UTF8
    }
} else {
    W "（无日志 —— 任务可能未运行）"
}

# ---------------------------------------------------------------- 5. 清理
Sec "5. 清理任务与临时文件"
try {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction Stop
    W "[OK] 任务已注销"
} catch {
    W ("注销任务失败: " + $_.Exception.Message)
}
Remove-Item $inner -Force -ErrorAction SilentlyContinue

# ---------------------------------------------------------------- 6. 验证
Sec "6. 最终验证"
$key = 'HKLM:\SOFTWARE\Microsoft\Windows Defender'
$bad = @()
foreach ($n in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    $v = (Get-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue).$n
    if ($null -ne $v) { $bad += ($n + " = " + $v) }
}
if ($bad.Count -eq 0) { W "✓ 两个禁用标志均已清除" } else { foreach ($b in $bad) { W ("✗ " + $b) } }

$svc = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
W ("WinDefend: " + $svc.Status + " / " + $svc.StartType)
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
if ($mp) {
    W ("反病毒启用 : " + $mp.AntivirusEnabled)
    W ("实时保护   : " + $mp.RealTimeProtectionEnabled)
    W ("运行模式   : " + $mp.AMRunningMode)
    W ("引擎版本   : " + $mp.AMEngineVersion)
}

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
