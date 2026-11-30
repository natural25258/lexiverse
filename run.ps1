# ============================================================
# 词境 LexiVerse 本地一键启动
# 用法：右键"使用 PowerShell 运行"，或双击 start.bat
# 配置：项目根目录下的 .env（参考 .env.example）
# ============================================================
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot

Write-Host ""
Write-Host "===== 词境 LexiVerse 本地启动 =====" -ForegroundColor Cyan

# ---------- 1. 读取 .env ----------
$EnvFile = Join-Path $Root ".env"

function Read-DotEnv([string]$path) {
    $map = @{}
    if (-not (Test-Path $path)) { return $map }
    Get-Content $path -Encoding UTF8 | ForEach-Object {
        $line = $_.Trim()
        if ($line -eq "" -or $line.StartsWith("#")) { return }
        $i = $line.IndexOf("=")
        if ($i -lt 1) { return }
        $k = $line.Substring(0, $i).Trim()
        $v = $line.Substring($i + 1).Trim().Trim('"').Trim("'")
        $map[$k] = $v
    }
    return $map
}

if (-not (Test-Path $EnvFile)) {
    Write-Host "[提示] 未找到 $EnvFile" -ForegroundColor Yellow
    Write-Host "       请复制 .env.example 为 .env 并填写后再启动。" -ForegroundColor Yellow
}

$envMap = Read-DotEnv $EnvFile
foreach ($k in $envMap.Keys) {
    [Environment]::SetEnvironmentVariable($k, $envMap[$k], "Process")
}

if (-not $envMap["DEEPSEEK_API_KEY"] -and -not $env:DEEPSEEK_API_KEY) {
    Write-Host "[警告] 未配置 DEEPSEEK_API_KEY，【生成文章】不可用，其余功能正常。" -ForegroundColor Yellow
    $ans = Read-Host "       是否仍继续启动？(y/n)"
    if ($ans -ne 'y') { exit 1 }
}

# ---------- 2. 检查 MySQL ----------
$Svc = Get-Service -Name "MySQL80" -ErrorAction SilentlyContinue
if ($Svc) {
    if ($Svc.Status -ne 'Running') {
        Write-Host "[MySQL] 服务未运行，尝试启动..." -ForegroundColor Yellow
        try { Start-Service MySQL80 -ErrorAction Stop; Write-Host "[MySQL] 已启动" -ForegroundColor Green }
        catch {
            Write-Host "[MySQL] 自动启动失败（需要管理员权限）。请手动启动 MySQL80 服务。" -ForegroundColor Red
            pause; exit 1
        }
    } else { Write-Host "[MySQL] 运行中" -ForegroundColor Green }
} else {
    Write-Host "[MySQL] 未找到 MySQL80 服务，请确认 MySQL 已安装" -ForegroundColor Red
    pause; exit 1
}

# ---------- 3. 后端（9000） ----------
if (-not (Get-NetTCPConnection -LocalPort 9000 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "[后端] 启动中（首次编译约 30~60 秒）..." -ForegroundColor Yellow
    # 子进程继承当前进程的环境变量，API Key 不会出现在命令行里
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\backend'; .\mvnw.cmd spring-boot:run" -WindowStyle Minimized

    $ok = $false
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Get-NetTCPConnection -LocalPort 9000 -State Listen -ErrorAction SilentlyContinue) { $ok = $true; break }
        Write-Host "." -NoNewline
    }
    if ($ok) { Write-Host ""; Write-Host "[后端] 就绪 :9000" -ForegroundColor Green }
    else { Write-Host ""; Write-Host "[后端] 180 秒内未就绪，请查看后端窗口的报错" -ForegroundColor Red }
} else {
    Write-Host "[跳过] 9000 端口已有服务" -ForegroundColor Yellow
}

# ---------- 4. 前端（5173） ----------
if (-not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "[前端] 启动中..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npm run dev" -WindowStyle Minimized

    $ok = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) { $ok = $true; break }
    }
    if ($ok) { Write-Host "[前端] 就绪 :5173" -ForegroundColor Green }
    else { Write-Host "[前端] 30 秒内未就绪，请查看前端窗口的报错" -ForegroundColor Red }
} else {
    Write-Host "[跳过] 5173 端口已有服务" -ForegroundColor Yellow
}

# ---------- 5. 打开浏览器 ----------
Write-Host ""
Write-Host "全部就绪，正在打开浏览器..." -ForegroundColor Cyan
Start-Process "http://localhost:5173"
Write-Host "关闭服务：运行 stop.ps1（或直接关掉两个最小化的窗口）"
