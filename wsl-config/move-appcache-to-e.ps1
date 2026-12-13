#Requires -Version 7.0
# ==============================================================================
#  应用缓存迁移到 E 盘（第 1、2、3 步）
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-appcache-to-e.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-appcache-to-e.ps1 -DryRun
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-appcache-to-e.ps1 -Rollback
#
#  第 1 步：删除纯缓存（可直接删，不影响功能）
#  --------------------------------------------------------------------------
#    Chrome OptGuideOnDeviceModel   4072 MB   AI 模型，会重新下载
#    VS Code CachedExtensionVSIXs   1762 MB   已装扩展的安装包副本
#    NVIDIA DXCache                 1297 MB   着色器缓存，自动重建
#    Chrome Default\Cache            396 MB
#    Chrome Default\Code Cache       258 MB
#
#  第 2 步：开发者缓存改用环境变量（官方支持，最安全）
#  --------------------------------------------------------------------------
#    目标根: E:\DevCache
#    NUGET_PACKAGES     .nuget\packages        1894 MB
#    pnpm store-dir     Local\pnpm\store       1169 MB
#    npm cache          Local\npm-cache         282 MB
#    PIP_CACHE_DIR      Local\pip\Cache         347 MB
#    UV_CACHE_DIR       Local\uv                （当前为空，预防性设置）
#    GOPATH             ~\go                    589 MB
#
#  第 3 步：VS Code 目录改用 junction（路径不变，程序无感）
#  --------------------------------------------------------------------------
#    .vscode\extensions      3676 MB  ->  E:\DevCache\vscode-extensions
#    AppData\Roaming\Code    2625 MB  ->  E:\DevCache\vscode-user-data
#
#  ⚠️ 前置条件
#  --------------------------------------------------------------------------
#    · VS Code 必须完全退出（否则 extensions 目录被占用）
#    · Chrome 可以开着，被占用的缓存文件会跳过
#
#  回滚
#  --------------------------------------------------------------------------
#    -Rollback 会：删掉 junction、把数据搬回、清空设置的环境变量。
#    不会删除 E:\DevCache 里已经搬过去的数据，只搬回。
# ==============================================================================

param([switch]$DryRun, [switch]$Rollback)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'move-appcache.log'
$devRoot = 'E:\DevCache'
$U = 'C:\Users\琳珉琨珸'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function GetFreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 3) }
function GetMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $x = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $x) { return 0 }
    return [math]::Round($x / 1MB, 0)
}
function IsJunction([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return $false }
    $i = Get-Item -LiteralPath $p -Force
    return [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null

# ---------------------------------------------------------------- 迁移清单
$moveList = @(
    # 第 2 步：开发者缓存（环境变量方式）
    @{ Step=2; Label='nuget packages'; Src="$U\.nuget\packages";            Dst="$devRoot\nuget";           Env='NUGET_PACKAGES';                 EnvVal="$devRoot\nuget" },
    @{ Step=2; Label='pnpm store';     Src="$U\AppData\Local\pnpm\store";     Dst="$devRoot\pnpm";            Env='';                               EnvVal='' },
    @{ Step=2; Label='npm-cache';      Src="$U\AppData\Local\npm-cache";     Dst="$devRoot\npm";             Env='npm_config_cache';               EnvVal="$devRoot\npm" },
    @{ Step=2; Label='pip Cache';      Src="$U\AppData\Local\pip\Cache";     Dst="$devRoot\pip";             Env='PIP_CACHE_DIR';                  EnvVal="$devRoot\pip" },
    @{ Step=2; Label='go (GOPATH)';    Src="$U\go";                          Dst="$devRoot\go";              Env='GOPATH';                         EnvVal="$devRoot\go" },
    # 第 3 步：VS Code（junction 方式）
    @{ Step=3; Label='VS Code 扩展';    Src="$U\.vscode\extensions";          Dst="$devRoot\vscode-extensions"; Env=''; EnvVal='' },
    @{ Step=3; Label='VS Code 用户数据'; Src="$U\AppData\Roaming\Code";        Dst="$devRoot\vscode-user-data";  Env=''; EnvVal='' }
)

# ---------------------------------------------------------------- 回滚
if ($Rollback) {
    "==================== 回滚 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
    Write-Host "==================== 回滚 ====================" -ForegroundColor Cyan
    foreach ($m in ($moveList | Sort-Object { $_.Step } -Descending)) {
        if (-not (Test-Path -LiteralPath $m.Src)) { W ("[跳过] 不存在: " + $m.Src); continue }
        if (-not (IsJunction $m.Src)) { W ("[跳过] 非 junction: " + $m.Label); continue }
        if (-not (Test-Path -LiteralPath $m.Dst)) { W ("[跳过] 目标缺失: " + $m.Dst); continue }
        if ($DryRun) { W ("预演回滚: " + $m.Label); continue }
        & cmd.exe /c rmdir "`"$($m.Src)`"" 2>&1 | Out-Null
        if (Test-Path -LiteralPath $m.Src) { W ("[失败] 删 junction: " + $m.Src); continue }
        $null = & robocopy.exe $m.Dst $m.Src /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
        W ("[OK] 还原 " + $m.Label)
    }
    foreach ($e in @('NUGET_PACKAGES','npm_config_cache','PIP_CACHE_DIR','GOPATH')) {
        if (-not $DryRun) { [Environment]::SetEnvironmentVariable($e, $null, 'User'); W ("已清除环境变量 " + $e) }
    }
    W ("C 盘可用: " + (GetFreeGB) + " GB")
    exit 0
}

"==================== 应用缓存迁移 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
Write-Host "==================== 应用缓存迁移 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$free0 = GetFreeGB
W ("C 盘可用(前): " + $free0 + " GB")

# ---------------------------------------------------------------- 预检
Sec "0. 预检"
$vscode = Get-Process -Name 'Code' -ErrorAction SilentlyContinue
if ($vscode) {
    W ("⚠️ VS Code 正在运行（" + @($vscode).Count + " 个进程）—— 请先完全退出，否则扩展目录搬不动")
} else {
    W "VS Code 未运行 ✓"
}
$chrome = Get-Process -Name 'chrome' -ErrorAction SilentlyContinue
W ("Chrome: " + $(if ($chrome) { "运行中（" + @($chrome).Count + " 进程），缓存可能部分被占用" } else { "未运行" }))

# ---------------------------------------------------------------- 第 1 步
Sec "1. 删除纯缓存"
$caches = @(
    @{ N='Chrome AI 模型';      P="$U\AppData\Local\Google\Chrome\User Data\OptGuideOnDeviceModel" },
    @{ N='NVIDIA DXCache';     P="$U\AppData\Local\NVIDIA\DXCache" },
    @{ N='VS Code CachedVSIX'; P="$U\AppData\Roaming\Code\CachedExtensionVSIXs" },
    @{ N='Chrome Cache';       P="$U\AppData\Local\Google\Chrome\User Data\Default\Cache" },
    @{ N='Chrome Code Cache';  P="$U\AppData\Local\Google\Chrome\User Data\Default\Code Cache" },
    @{ N='Chrome GPUCache';    P="$U\AppData\Local\Google\Chrome\User Data\Default\GPUCache" },
    @{ N='Edge GPUCache';      P="$U\AppData\Local\Microsoft\Edge\User Data\Default\GPUCache" }
)
$cacheFreed = 0
foreach ($c in $caches) {
    $sz0 = GetMB $c.P
    if ($sz0 -eq 0) { W ("{0,-22} 已空/不存在" -f $c.N); continue }
    if ($DryRun) { W ("{0,-22} {1,6} MB  （预演，不删）" -f $c.N, $sz0); continue }
    $locked = 0; $ok = 0
    Get-ChildItem -LiteralPath $c.P -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop; $ok++ } catch { $locked++ }
    }
    $sz1 = GetMB $c.P
    $freed = $sz0 - $sz1
    $cacheFreed += $freed
    W ("{0,-22} 释放 {1,6} MB{2}" -f $c.N, $freed, $(if ($locked -gt 0) { "   (" + $locked + " 项被占用)" } else { "" }))
}
W ("第 1 步合计释放: " + $cacheFreed + " MB")

# ---------------------------------------------------------------- 第 2、3 步
Sec "2-3. 搬移并建立 junction"
foreach ($m in ($moveList | Sort-Object { $_.Step })) {
    if (-not (Test-Path -LiteralPath $m.Src)) {
        W ("[{0}] {1,-20} 源不存在，跳过" -f $m.Step, $m.Label)
        # 仍设置环境变量（让新数据写到 E 盘）
        if ($m.Env -and -not $DryRun) {
            [Environment]::SetEnvironmentVariable($m.Env, $m.EnvVal, 'User')
            W ("     已设置 " + $m.Env + " = " + $m.EnvVal)
        }
        continue
    }
    if (IsJunction $m.Src) {
        W ("[{0}] {1,-20} 已是 junction，跳过" -f $m.Step, $m.Label)
        if ($m.Env -and -not $DryRun) {
            [Environment]::SetEnvironmentVariable($m.Env, $m.EnvVal, 'User')
        }
        continue
    }
    $sz = GetMB $m.Src
    if ($DryRun) {
        W ("[{0}] {1,-20} {2,6} MB -> {3}" -f $m.Step, $m.Label, $sz, $m.Dst)
        if ($m.Env) { W ("     将设置 " + $m.Env + " = " + $m.EnvVal) }
        continue
    }

    Write-Host ("  [{0}] 搬移 {1} ({2} MB) ..." -f $m.Step, $m.Label, $sz) -ForegroundColor Yellow
    $parent = Split-Path $m.Dst -Parent
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }

    $null = & robocopy.exe $m.Src $m.Dst /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
    $rc = $LASTEXITCODE
    if ($rc -ge 8) {
        W ("     [失败] robocopy rc=" + $rc)
        continue
    }
    if (Test-Path -LiteralPath $m.Src) {
        try { Remove-Item -LiteralPath $m.Src -Recurse -Force -ErrorAction Stop } catch {}
    }
    if (Test-Path -LiteralPath $m.Src) {
        W ("     [失败] 源目录仍存在（可能被占用）：" + $m.Src)
        continue
    }
    $null = & cmd.exe /c mklink /J "`"$($m.Src)`"" "`"$($m.Dst)`"" 2>&1
    if ((Test-Path -LiteralPath $m.Src) -and (IsJunction $m.Src)) {
        W ("[OK] {0,-20} -> {1}  ({2} MB)" -f $m.Label, $m.Dst, $sz)
    } else {
        W ("[失败] 建 junction: " + $m.Label)
        continue
    }
    if ($m.Env) {
        [Environment]::SetEnvironmentVariable($m.Env, $m.EnvVal, 'User')
        W ("     环境变量 " + $m.Env + " = " + $m.EnvVal)
    }
}

# ---------------------------------------------------------------- UV_CACHE_DIR
Sec "4. 预防性设置 UV_CACHE_DIR"
if (-not $DryRun) {
    [Environment]::SetEnvironmentVariable('UV_CACHE_DIR', "$devRoot\uv", 'User')
    W ("UV_CACHE_DIR = " + $devRoot + "\uv")
} else {
    W ("将设置 UV_CACHE_DIR = " + $devRoot + "\uv")
}

# ---------------------------------------------------------------- 提示命令
Sec "5. 需要在应用内执行的命令（我没替你跑）"
Write-Host "  以下命令会改各工具自己的配置文件，请你在终端里执行：" -ForegroundColor Yellow
Write-Host ""
Write-Host "    pnpm config set store-dir E:\DevCache\pnpm" -ForegroundColor Cyan
Write-Host "    npm config set cache E:\DevCache\npm" -ForegroundColor Cyan
Write-Host "    pip config set global.cache-dir E:\DevCache\pip" -ForegroundColor Cyan
Write-Host ""
Write-Host "  说明：环境变量已设好，但这些工具优先读自己的配置文件。" -ForegroundColor DarkGray

# ---------------------------------------------------------------- 验证
Sec "6. 验证"
foreach ($m in ($moveList | Sort-Object { $_.Step })) {
    if (-not (Test-Path -LiteralPath $m.Src)) { W ("[缺失] " + $m.Label); continue }
    $isJ = IsJunction $m.Src
    $n = @(Get-ChildItem -LiteralPath $m.Src -Recurse -File -Force -ErrorAction SilentlyContinue).Count
    W ("[{0}] {1,-20} junction={2,-5} 文件={3}" -f $(if ($isJ -and $n -gt 0) { 'OK' } else { '!!' }), $m.Label, $isJ, $n)
}
Write-Host ""
Write-Host "  环境变量:"
foreach ($e in @('NUGET_PACKAGES','npm_config_cache','PIP_CACHE_DIR','UV_CACHE_DIR','GOPATH')) {
    W ("    " + $e + " = " + [Environment]::GetEnvironmentVariable($e, 'User'))
}

Sec "7. 结果"
$free1 = GetFreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
Write-Host ("  回滚: pwsh -File " + $PSCommandPath + " -Rollback") -ForegroundColor Gray
