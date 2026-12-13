#Requires -Version 7.0
# ==============================================================================
#  恢复 DSH desktop profile（从 pnpm virtual store 里的旧 project 快照）
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\restore-dsh-profile.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\restore-dsh-profile.ps1 -DryRun
#
#  背景
#  --------------------------------------------------------------------------
#  2026-12-07 12:16~12:18，desktop profile 被重置：
#     - node_modules 消失
#     - package.json 的 dependencies 被清空为 {}
#     - cordis.patch.yml 退化为 3 条 UI 配置
#  但 pnpm virtual store 里保留了旧版完整快照：
#     E:\DevCache\pnpm\v11\projects\fdca44eb4a30e6e52a01f3a7937af99b\
#        package.json        15 个插件
#        cordis.patch.yml    5.7 KB 完整配置
#        cordis.yml / pnpm-workspace.yaml / pnpm-lock.yaml
#        node_modules\       85 个包 / 186.6 MB，0 个链接
#
#  做的事
#  --------------------------------------------------------------------------
#     1. 先把当前（被重置的）profile 备份到 D:\Backups
#     2. 从快照复制 6 个配置文件 + 整个 node_modules
#     3. 校验插件数量与版本
#     4. 提示重启 DSH
#
#  ⚠️ 恢复后需要重启 DSH 才能加载插件。
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$src  = 'E:\DevCache\pnpm\v11\projects\fdca44eb4a30e6e52a01f3a7937af99b'
$dst  = 'C:\Users\琳珉琨珸\.dsh\profiles\desktop'
$bak  = 'D:\Backups\dsh-profile-reset-20261207'
$logFile = 'D:\Backups\restore-dsh-profile.log'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function GetMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $x = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $x) { return 0 }
    return [math]::Round($x / 1MB, 1)
}

New-Item -ItemType Directory -Path 'D:\Backups' -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 恢复 DSH desktop profile ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== 恢复 DSH desktop profile ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
W ("源  : " + $src)
W ("目标: " + $dst)

# ---------------------------------------------------------------- 前置检查
Sec "0. 前置检查"
if (-not (Test-Path -LiteralPath $src)) {
    W ("❌ 快照目录不存在: " + $src)
    exit 1
}
$srcPkg = Join-Path $src 'package.json'
if (-not (Test-Path -LiteralPath $srcPkg)) {
    W "❌ 快照里没有 package.json"
    exit 1
}
$srcJson = Get-Content -LiteralPath $srcPkg -Raw -Encoding UTF8 | ConvertFrom-Json
$depCount = @($srcJson.dependencies.PSObject.Properties).Count
$bundleCount = @($srcJson.dsh.profile.bundles).Count
W ("快照 package.json: " + $depCount + " 个依赖，" + $bundleCount + " 个 bundles")

$srcNm = Join-Path $src 'node_modules'
$srcNmDirs = 0
if (Test-Path -LiteralPath $srcNm) {
    $srcNmDirs = @(Get-ChildItem -LiteralPath $srcNm -Directory -Force -ErrorAction SilentlyContinue).Count
    W ("快照 node_modules: " + $srcNmDirs + " 个目录 / " + (GetMB $srcNm) + " MB")
} else {
    W "⚠️ 快照里没有 node_modules"
}

if (-not (Test-Path -LiteralPath $dst)) {
    W ("❌ 目标 profile 不存在: " + $dst)
    exit 1
}
$dstFiles = @(Get-ChildItem -LiteralPath $dst -Force -ErrorAction SilentlyContinue)
W ("当前 profile 有 " + $dstFiles.Count + " 个条目，大小 " + (GetMB $dst) + " MB")

# 检查 DSH 是否在运行
$dsh = @(Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)
W ("DSH 进程: " + $dsh.Count + " 个" + $(if ($dsh.Count -gt 0) { "（恢复后需重启）" } else { "" }))

if ($DryRun) {
    W ""
    W "预演：将备份当前 profile 并复制以下内容"
    W ("  package.json / cordis.yml / cordis.patch.yml / pnpm-workspace.yaml / pnpm-lock.yaml")
    W ("  node_modules\ （" + $srcNmDirs + " 个目录 / " + (GetMB $srcNm) + " MB）")
    exit 0
}

# ---------------------------------------------------------------- 备份
Sec "1. 备份当前（被重置的）profile"
if (Test-Path -LiteralPath $bak) {
    W ("备份目录已存在，删除旧的: " + $bak)
    try { Remove-Item -LiteralPath $bak -Recurse -Force -ErrorAction Stop } catch { W ("  删除失败: " + $_.Exception.Message) }
}
New-Item -ItemType Directory -Path $bak -Force | Out-Null
$null = & robocopy.exe $dst $bak /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
W ("已备份到 " + $bak + "  （" + (GetMB $bak) + " MB）")

# ---------------------------------------------------------------- 复制配置
Sec "2. 复制配置文件"
$configFiles = @('package.json', 'cordis.yml', 'cordis.patch.yml', 'pnpm-workspace.yaml', 'pnpm-lock.yaml')
foreach ($f in $configFiles) {
    $s = Join-Path $src $f
    $d = Join-Path $dst $f
    if (-not (Test-Path -LiteralPath $s)) { W ("[跳过] 源不存在: " + $f); continue }
    try {
        Copy-Item -LiteralPath $s -Destination $d -Force -ErrorAction Stop
        $ok = (Get-Item -LiteralPath $d).Length -eq (Get-Item -LiteralPath $s).Length
        W ("[{0}] {1,-24} {2,8} 字节" -f $(if ($ok) { 'OK' } else { '!!' }), $f, (Get-Item -LiteralPath $d).Length)
    } catch {
        W ("[失败] " + $f + ": " + $_.Exception.Message)
    }
}

# ---------------------------------------------------------------- 复制 node_modules
Sec "3. 复制 node_modules"
$dstNm = Join-Path $dst 'node_modules'
if (-not (Test-Path -LiteralPath $srcNm)) {
    W "快照里没有 node_modules，跳过（需自行 pnpm install）"
} else {
    if (Test-Path -LiteralPath $dstNm) {
        W "目标 node_modules 已存在，先删除"
        try { Remove-Item -LiteralPath $dstNm -Recurse -Force -ErrorAction Stop } catch { W ("  删除失败: " + $_.Exception.Message) }
    }
    Write-Host ("  复制 " + (GetMB $srcNm) + " MB ...") -ForegroundColor Yellow
    $null = & robocopy.exe $srcNm $dstNm /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
    $rc = $LASTEXITCODE
    $newDirs = @(Get-ChildItem -LiteralPath $dstNm -Directory -Force -ErrorAction SilentlyContinue).Count
    W ("robocopy rc=" + $rc + "   结果: " + $newDirs + " 个目录 / " + (GetMB $dstNm) + " MB" + $(if ($rc -lt 8) { "  ✓" } else { "  ⚠️" }))
}

# ---------------------------------------------------------------- 校验
Sec "4. 校验"
W "配置文件:"
foreach ($f in $configFiles) {
    $d = Join-Path $dst $f
    W ("  {0,-24} {1}" -f $f, $(if (Test-Path -LiteralPath $d) { "有 " + (Get-Item -LiteralPath $d).Length + " 字节" } else { "缺失" }))
}
W ""
$dstPkg = Join-Path $dst 'package.json'
if (Test-Path -LiteralPath $dstPkg) {
    try {
        $dstJson = Get-Content -LiteralPath $dstPkg -Raw -Encoding UTF8 | ConvertFrom-Json
        $d2 = @($dstJson.dependencies.PSObject.Properties).Count
        $b2 = @($dstJson.dsh.profile.bundles).Count
        W ("package.json 依赖 " + $d2 + " 个，bundles " + $b2 + " 个")
        W ""
        W "依赖清单:"
        $dstJson.dependencies.PSObject.Properties | ForEach-Object {
            $pkgDir = Join-Path $dstNm $_.Name
            $installed = if (Test-Path -LiteralPath $pkgDir) { '已安装' } else { '缺' }
            W ("  {0,-56} {1,-12} {2}" -f $_.Name, $_.Value, $installed) -ForegroundColor $(if ($installed -eq '已安装') { 'Green' } else { 'Red' })
        }
    } catch {
        W ("package.json 解析失败: " + $_.Exception.Message)
    }
}

W ""
$finalDirs = @(Get-ChildItem -LiteralPath $dstNm -Directory -Force -ErrorAction SilentlyContinue).Count
W ("node_modules 目录数: " + $finalDirs + " / " + (GetMB $dstNm) + " MB")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host "  ⚠️ 需要重启 DSH 才能加载插件" -ForegroundColor Yellow
Write-Host ("  备份: " + $bak) -ForegroundColor Gray
Write-Host ("  日志: " + $logFile) -ForegroundColor Gray
