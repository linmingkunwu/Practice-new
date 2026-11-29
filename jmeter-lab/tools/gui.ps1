# GUI 辅助：DPI 感知、窗口定位、区域截图、鼠标点击、键盘输入
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, IntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

[W32]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

function Get-ScreenSize {
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    return [pscustomobject]@{ Width = $b.Width; Height = $b.Height }
}

function Find-JMeterWindow {
    param([string]$TitleLike = 'Apache JMeter', [int]$TimeoutSec = 90)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        $procs = Get-Process -Name 'java', 'javaw' -ErrorAction SilentlyContinue
        foreach ($p in $procs) {
            foreach ($h in @($p.MainWindowHandle)) {
                if ($h -ne [IntPtr]::Zero) {
                    $sb = New-Object System.Text.StringBuilder 512
                    [W32]::GetWindowText($h, $sb, 512) | Out-Null
                    $t = $sb.ToString()
                    if ($t -like "*$TitleLike*") {
                        return [pscustomobject]@{ Handle = $h; Title = $t; Pid = $p.Id }
                    }
                }
            }
        }
        Start-Sleep -Milliseconds 400
    }
    return $null
}

function Show-WindowMaximized {
    param([IntPtr]$Handle)
    [W32]::ShowWindow($Handle, 3) | Out-Null   # SW_MAXIMIZE
    [W32]::SetForegroundWindow($Handle) | Out-Null
    Start-Sleep -Milliseconds 700
}

function Get-WindowRect {
    param([IntPtr]$Handle)
    $r = New-Object W32+RECT
    [W32]::GetWindowRect($Handle, [ref]$r) | Out-Null
    return [pscustomobject]@{ X = $r.Left; Y = $r.Top; W = ($r.Right - $r.Left); H = ($r.Bottom - $r.Top) }
}

function Save-Screenshot {
    param([string]$Path, [int]$X = 0, [int]$Y = 0, [int]$W = 0, [int]$H = 0, [IntPtr]$Handle = [IntPtr]::Zero)
    if ($Handle -ne [IntPtr]::Zero) {
        $r = Get-WindowRect -Handle $Handle
        $X = $r.X; $Y = $r.Y; $W = $r.W; $H = $r.H
    }
    if ($W -le 0 -or $H -le 0) {
        $s = Get-ScreenSize
        $X = 0; $Y = 0; $W = $s.Width; $H = $s.Height
    }
    $bmp = New-Object System.Drawing.Bitmap $W, $H
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($X, $Y, 0, 0, (New-Object System.Drawing.Size $W, $H))
    $g.Dispose()
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return $Path
}

function Invoke-Click {
    param([int]$X, [int]$Y, [switch]$Double)
    [W32]::SetCursorPos($X, $Y) | Out-Null
    Start-Sleep -Milliseconds 120
    [W32]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)   # LEFTDOWN
    Start-Sleep -Milliseconds 60
    [W32]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)   # LEFTUP
    if ($Double) {
        Start-Sleep -Milliseconds 60
        [W32]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
        Start-Sleep -Milliseconds 60
        [W32]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
    }
    Start-Sleep -Milliseconds 250
}

function Send-Keys {
    param([string]$Keys, [int]$DelayMs = 300)
    [System.Windows.Forms.SendKeys]::SendWait($Keys)
    Start-Sleep -Milliseconds $DelayMs
}

function Set-WindowFixed {
    param([IntPtr]$Handle, [int]$X = 0, [int]$Y = 0, [int]$W = 2560, [int]$H = 1539)
    [W32]::ShowWindow($Handle, 9) | Out-Null      # SW_RESTORE，避免最大化状态干扰
    Start-Sleep -Milliseconds 400
    [W32]::SetWindowPos($Handle, [IntPtr]::Zero, $X, $Y, $W, $H, 0x0004 -bor 0x0010) | Out-Null  # NOZORDER|NOACTIVATE
    Start-Sleep -Milliseconds 500
    [W32]::SetForegroundWindow($Handle) | Out-Null
    Invoke-Click -X ($X + 500) -Y ($Y + 12)
    Start-Sleep -Milliseconds 500
}

function Start-JMeterPlan {
    param([string]$Plan, [int]$TimeoutSec = 120)
    # 关闭残留实例
    Get-Process java, javaw -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*Apache JMeter*' } | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
    $bin = 'E:\Git\jmeter-lab\apache-jmeter-5.6.3\bin'
    $env:JMETER_LANGUAGE = '-Duser.language=zh -Duser.country=CN'
    $args = @()
    if ($Plan) { $args = @('-t', $Plan) }
    Start-Process -FilePath (Join-Path $bin 'jmeterw.cmd') -ArgumentList $args -WorkingDirectory $bin
    $w = $null
    for ($i = 0; $i -lt $TimeoutSec; $i++) {
        Start-Sleep -Milliseconds 800
        $w = Find-JMeterWindow -TimeoutSec 1
        if ($w) { break }
    }
    if (-not $w) { throw 'JMeter window not found' }
    Start-Sleep -Seconds 1
    Set-WindowFixed -Handle $w.Handle
    return $w
}

function Select-TreeIndex {
    param([int]$Index, [int]$TreeX = 150, [int]$TreeY = 150)
    Invoke-Click -X $TreeX -Y $TreeY          # 点树区域获得焦点（默认落在根节点行）
    Send-Keys -Keys '{HOME}' -DelayMs 250
    for ($i = 0; $i -lt $Index; $i++) { Send-Keys -Keys '{DOWN}' -DelayMs 110 }
    Start-Sleep -Milliseconds 450
}

function Expand-AllNodes {
    Invoke-Click -X 324 -Y 110               # 工具栏“展开全部”
    Start-Sleep -Milliseconds 600
}

function Start-Test {
    Send-Keys -Keys '^r' -DelayMs 400        # 运行 -> 启动
}

function Test-NvidiaToast {
    # 检测右上角 NVIDIA 悬浮提示（绿色方块 + 黑底），有则返回 $true
    $bmp = New-Object System.Drawing.Bitmap 60, 60
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen(2290, 80, 0, 0, (New-Object System.Drawing.Size 60, 60))
    $g.Dispose()
    $green = 0
    for ($x = 0; $x -lt 60; $x += 4) {
        for ($y = 0; $y -lt 60; $y += 4) {
            $c = $bmp.GetPixel($x, $y)
            if ($c.G -gt 120 -and $c.R -lt 170 -and $c.B -lt 90) { $green++ }
        }
    }
    $bmp.Dispose()
    return ($green -gt 15)
}

function Save-ShotClean {
    param([string]$Path, [int]$H = 700, [int]$WaitSec = 20)
    for ($i = 0; $i -lt $WaitSec; $i++) {
        if (-not (Test-NvidiaToast)) { break }
        Start-Sleep -Seconds 1
    }
    Save-Screenshot -Path $Path -X 0 -Y 0 -W 2560 -H $H | Out-Null
}