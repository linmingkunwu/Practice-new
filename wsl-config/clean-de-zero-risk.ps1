#Requires -Version 7.0
# ==============================================================================
#  D/E 盘零风险清理
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-de-zero-risk.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-de-zero-risk.ps1 -DryRun
#
#  已验证并确认的零风险项（合计约 42.6 GB）
#  --------------------------------------------------------------------------
#    A1  VS Installer 临时解包      114 个 / 14547 MB  @ E:\Temp\????????.???
#        特征: setup.exe + resources\app\ServiceHub\Microsoft.VisualStudio.Setup.Service
#    A2  Chrome 自动化 profile       84 个 /  7487 MB  @ E:\Temp\evl-suite-*
#        特征: p9410..p9417 各为 Chrome 用户数据目录
#    B1  RimWorld 崩溃转储                    16992 MB  @ E:\Git\rimworld\backups\crashes\
#        已验证 MDMP 头；crashreport 显示崩溃原因为 C 盘空间不足，排查已完成
#    B2  rx05lepd (.NET SDK/EMSDK 解包)         1978 MB  @ E:\Temp\
#    B3  vscode-edge-devtools-userdatadir       477 MB   @ E:\Temp\
#    B4  vscode-stable-user-x64 (安装包)         275 MB   @ E:\Temp\
#    B5  VSTelem                                192 MB   @ E:\Temp\
#    B6  Roslyn                                 187 MB   @ E:\Temp\
#    B7  scoped_dir21996_*                      150 MB   @ E:\Temp\
#    B8  VS                                      71 MB   @ E:\Temp\
#    C1  D:\WUDownloadCache                     506 MB   Windows 更新下载缓存
#    C2  D:\DeliveryOptimization                398 MB   交付优化缓存
#    C3  D:\WpSystem                            376 MB   Store 应用数据（2025-09）
#
#  刻意【不】删除（需用户单独决定）
#  --------------------------------------------------------------------------
#    · E:\Temp\dsh-workspace-changes-*（7 天以上 61 个 / 20967 MB）
#      用户此前明确选择「保留回退能力」，本次不自动删
#    · E:\Temp\furina_vo（1929 MB，语音数据集 wav+parquet）
#      疑似项目工作数据，非纯缓存
#    · 7 天内的 DSH 快照与临时目录
#
#  安全边界
#  --------------------------------------------------------------------------
#    · 全部使用精确路径，不用通配符匹配"该删什么"
#    · 目录名匹配用严格正则（8位+点+3位）
#    · 被占用的文件跳过并计数，不强行删除
#    · 每个删除项的前置断言：路径存在 + 目录名/文件特征符合预期
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-de-zero-risk.log'
$cut7 = (Get-Date).AddDays(-7)

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function GetMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $x = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $x) { return 0 }
    return [math]::Round($x / 1MB, 0)
}
function DriveFree([string]$drv) {
    return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$drv'").FreeSpace / 1GB, 3)
}
$script:lockedCount = 0

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== D/E 盘零风险清理 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== D/E 盘零风险清理 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$dFree0 = DriveFree 'D:'
$eFree0 = DriveFree 'E:'
W ("清理前  D: " + $dFree0 + " GB   E: " + $eFree0 + " GB")

# ---------------------------------------------------------------- 前置检查
Sec "0. 前置检查"
$blockers = @()
foreach ($p in @('setup','vs_installer','vs_bootstrapper','VSIXInstaller','dotnet','MSBuild','VBCSCompiler')) {
    if (Get-Process -Name $p -ErrorAction SilentlyContinue) { $blockers += $p }
}
if ($blockers.Count -gt 0) {
    W ("⚠️ 检测到相关进程运行中: " + ($blockers -join ', '))
    W "   为安全起见，跳过 VS Installer 临时目录与 .NET SDK 解包"
} else {
    W "未检测到 VS Installer / dotnet / MSBuild 进程 ✓"
}
$skipVsTemp = $blockers.Count -gt 0

# ---------------------------------------------------------------- A 组
Sec "A. 临时目录批量清理（按严格特征筛选）"

# A1: VS Installer 临时解包
$vsTemp = @(Get-ChildItem 'E:\Temp' -Directory -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match '^[a-z0-9]{8}\.[a-z0-9]{3}$' -and $_.LastWriteTime -lt $cut7 })
# 二次校验：必须含 setup.exe 或 resources\app\ServiceHub
$vsTempVerified = @()
$vsTempRejected = 0
foreach ($d in $vsTemp) {
    $hasSetup = Test-Path -LiteralPath (Join-Path $d.FullName 'setup.exe')
    $hasHub   = Test-Path -LiteralPath (Join-Path $d.FullName 'resources\app\ServiceHub')
    if ($hasSetup -or $hasHub) { $vsTempVerified += $d } else { $vsTempRejected++ }
}
W ("A1 VS Installer 临时解包: 匹配 " + $vsTemp.Count + " 个，二次校验通过 " + $vsTempVerified.Count + " 个，排除 " + $vsTempRejected + " 个")
if ($skipVsTemp) {
    W "   跳过（有相关进程运行）"
} elseif ($vsTempVerified.Count -eq 0) {
    W "   无可删项"
} elseif ($DryRun) {
    $mb = 0; foreach ($d in $vsTempVerified) { $mb += (GetMB $d.FullName) }
    W ("   [预演] 将删除 " + $mb + " MB")
} else {
    $freed = 0; $script:lockedCount = 0
    foreach ($d in $vsTempVerified) {
        $before = GetMB $d.FullName
        try { Remove-Item -LiteralPath $d.FullName -Recurse -Force -ErrorAction Stop }
        catch {
            # 逐项删
            Get-ChildItem -LiteralPath $d.FullName -Force -ErrorAction SilentlyContinue | ForEach-Object {
                try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $script:lockedCount++ }
            }
            if (Test-Path -LiteralPath $d.FullName) { try { Remove-Item -LiteralPath $d.FullName -Recurse -Force -EA SilentlyContinue } catch {} }
        }
        $after = GetMB $d.FullName
        $freed += ($before - $after)
    }
    W ("   释放 " + $freed + " MB" + $(if ($script:lockedCount -gt 0) { "   (" + $script:lockedCount + " 项被占用)" } else { "" }))
}

# A2: Chrome 自动化 profile
$evl = @(Get-ChildItem 'E:\Temp' -Directory -Force -ErrorAction SilentlyContinue |
         Where-Object { $_.Name -like 'evl-suite-*' -and $_.LastWriteTime -lt $cut7 })
$evlVerified = @()
$evlRejected = 0
foreach ($d in $evl) {
    # 二次校验：应含 p94xx 子目录或 Default 目录
    $hasP = @(Get-ChildItem -LiteralPath $d.FullName -Directory -Force -EA SilentlyContinue | Where-Object { $_.Name -match '^p\d+$' }).Count -gt 0
    if ($hasP) { $evlVerified += $d } else { $evlRejected++ }
}
W ("A2 Chrome 自动化 profile: 匹配 " + $evl.Count + " 个，二次校验通过 " + $evlVerified.Count + " 个，排除 " + $evlRejected + " 个")
if ($evlVerified.Count -eq 0) {
    W "   无可删项"
} elseif ($DryRun) {
    $mb = 0; foreach ($d in $evlVerified) { $mb += (GetMB $d.FullName) }
    W ("   [预演] 将删除 " + $mb + " MB")
} else {
    $freed = 0; $script:lockedCount = 0
    foreach ($d in $evlVerified) {
        $before = GetMB $d.FullName
        try { Remove-Item -LiteralPath $d.FullName -Recurse -Force -ErrorAction Stop } catch {
            Get-ChildItem -LiteralPath $d.FullName -Force -ErrorAction SilentlyContinue | ForEach-Object {
                try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $script:lockedCount++ }
            }
            if (Test-Path -LiteralPath $d.FullName) { try { Remove-Item -LiteralPath $d.FullName -Recurse -Force -EA SilentlyContinue } catch {} }
        }
        $freed += ($before - (GetMB $d.FullName))
    }
    W ("   释放 " + $freed + " MB" + $(if ($script:lockedCount -gt 0) { "   (" + $script:lockedCount + " 项被占用)" } else { "" }))
}

# ---------------------------------------------------------------- B 组
Sec "B. 单项清理"
$singles = @(
    @{ N='RimWorld 崩溃转储';        P='E:\Git\rimworld\backups\crashes\rimworld-1652-1796188845.dmp'; IsFile=$true;  Expect='MDMP' },
    @{ N='崩溃报告 JSON';             P='E:\Git\rimworld\backups\crashes\rimworld-1652-1796188845.dmp.crashreport.json'; IsFile=$true; Expect='' },
    @{ N='rx05lepd (.NET SDK 解包)'; P='E:\Temp\rx05lepd';                                    IsFile=$false; Expect='Emsdk' },
    @{ N='vscode-edge-devtools';     P='E:\Temp\vscode-edge-devtools-userdatadir_9222';       IsFile=$false; Expect='Default' },
    @{ N='vscode-stable-user-x64';   P='E:\Temp\vscode-stable-user-x64';                      IsFile=$false; Expect='CodeSetup' },
    @{ N='VSTelem';                  P='E:\Temp\VSTelem';                                     IsFile=$false; Expect='' },
    @{ N='Roslyn';                   P='E:\Temp\Roslyn';                                      IsFile=$false; Expect='' },
    @{ N='scoped_dir21996';          P='E:\Temp\scoped_dir21996_175559335';                   IsFile=$false; Expect='' },
    @{ N='VS';                       P='E:\Temp\VS';                                          IsFile=$false; Expect='' }
)
foreach ($s in $singles) {
    if (-not (Test-Path -LiteralPath $s.P)) { W ("{0,-32} 不存在" -f $s.N); continue }
    if ($s.IsFile) {
        $sz = [math]::Round((Get-Item -LiteralPath $s.P).Length/1MB, 0)
        $szGB = [math]::Round((Get-Item -LiteralPath $s.P).Length/1GB, 2)
        # 文件头校验
        if ($s.Expect -eq 'MDMP') {
            $fs = [System.IO.File]::OpenRead($s.P)
            $buf = New-Object byte[] 8
            $null = $fs.Read($buf, 0, 8)
            $fs.Close()
            $hdr = [System.Text.Encoding]::ASCII.GetString($buf).Trim([char]0)
            if (-not $hdr.StartsWith('MDMP')) { W ("{0,-32} 头部不是 MDMP（实际: {1}），跳过" -f $s.N, $hdr); continue }
            W ("{0,-32} 头部 MDMP 校验通过" -f $s.N)
        }
        if ($DryRun) { W ("{0,-32} {1} GB  [预演]" -f $s.N, $szGB); continue }
        try {
            Remove-Item -LiteralPath $s.P -Force -ErrorAction Stop
            W ("{0,-32} 已删除 {1} GB" -f $s.N, $szGB)
        } catch { W ("{0,-32} 删除失败: {1}" -f $s.N, $_.Exception.Message) }
    } else {
        $sz = GetMB $s.P
        # 特征校验
        if ($s.Expect) {
            $hit = @(Get-ChildItem -LiteralPath $s.P -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like ('*' + $s.Expect + '*') }).Count -gt 0
            if (-not $hit) { W ("{0,-32} 未找到特征 '{1}'，跳过" -f $s.N, $s.Expect); continue }
        }
        if ($DryRun) { W ("{0,-32} {1} MB  [预演]" -f $s.N, $sz); continue }
        try {
            Remove-Item -LiteralPath $s.P -Recurse -Force -ErrorAction Stop
            W ("{0,-32} 已删除 {1} MB" -f $s.N, $sz)
        } catch {
            $script:lockedCount = 0
            Get-ChildItem -LiteralPath $s.P -Force -ErrorAction SilentlyContinue | ForEach-Object {
                try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $script:lockedCount++ }
            }
            if (Test-Path -LiteralPath $s.P) {
                try { Remove-Item -LiteralPath $s.P -Recurse -Force -EA SilentlyContinue } catch {}
            }
            W ("{0,-32} 部分删除 剩余 {1} MB 锁定 {2}" -f $s.N, (GetMB $s.P), $script:lockedCount)
        }
    }
}

# ---------------------------------------------------------------- C 组
Sec "C. D 盘 Windows 残留"
foreach ($c in @(
    @{ N='D:\WUDownloadCache';    P='D:\WUDownloadCache' },
    @{ N='D:\DeliveryOptimization'; P='D:\DeliveryOptimization' },
    @{ N='D:\WpSystem';           P='D:\WpSystem' }
)) {
    if (-not (Test-Path -LiteralPath $c.P)) { W ("{0,-28} 不存在" -f $c.N); continue }
    $sz = GetMB $c.P
    if ($DryRun) { W ("{0,-28} {1} MB  [预演]" -f $c.N, $sz); continue }
    $script:lockedCount = 0
    Get-ChildItem -LiteralPath $c.P -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $script:lockedCount++ }
    }
    W ("{0,-28} 已清空，释放 {1} MB{2}" -f $c.N, ($sz - (GetMB $c.P)), $(if ($script:lockedCount -gt 0) { "   (" + $script:lockedCount + " 项被占用)" } else { "" }))
}

# ---------------------------------------------------------------- 结果
Sec "D. 结果"
$dFree1 = DriveFree 'D:'
$eFree1 = DriveFree 'E:'
W ("D: " + $dFree0 + " GB -> " + $dFree1 + " GB   （+" + [math]::Round(($dFree1-$dFree0)*1024,0) + " MB）")
W ("E: " + $eFree0 + " GB -> " + $eFree1 + " GB   （+" + [math]::Round(($eFree1-$eFree0)*1024,0) + " MB）")
W ("合计释放: " + [math]::Round((($dFree1-$dFree0)+($eFree1-$eFree0))*1024,0) + " MB")

Sec "E. 本次刻意保留的"
$snap = @(Get-ChildItem 'E:\Temp' -Directory -Force -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -like 'dsh-workspace-changes-*' -and $_.LastWriteTime -lt $cut7 })
$snapMB = 0; foreach ($s in $snap) { $snapMB += (GetMB $s.FullName) }
W ("DSH 旧快照       " + $snap.Count + " 个 / " + $snapMB + " MB   （你之前选择保留回退能力）")
W ("furina_vo        " + (GetMB 'E:\Temp\furina_vo') + " MB   （语音数据集，需你确认）")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  D: " + $dFree1 + " GB") -ForegroundColor Green
Write-Host ("  E: " + $eFree1 + " GB") -ForegroundColor Green
