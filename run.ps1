# ============================================================
# 词境 LexiVerse 本地一键启动
# 用法：右键"使用 PowerShell 运行"，或双击 start.bat
# ============================================================
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot

Write-Host ""
Write-Host "===== 词境 LexiVerse 本地启动 =====" -ForegroundColor Cyan

# ---------- 1. 读取 DeepSeek API Key ----------
$EnvFile = "D:\桌面\WordLearn背单词出题工具\.env"
$ApiKey = ""
if (Test-Path $EnvFile) {
    $line = Get-Content $EnvFile -Encoding UTF8 | Where-Object { $_ -match '^\s*OLLAMA_API_KEY\s*=' } | Select-Object -First 1
    if ($line) { $ApiKey = ($line -replace '^\s*OLLAMA_API_KEY\s*=\s*', '').Trim() }
}
if (-not $ApiKey) {
    Write-Host "[错误] 未找到 DeepSeek API Key（$EnvFile 中 OLLAMA_API_KEY）" -ForegroundColor Red
    Write-Host "       没有它也能启动，但【生成文章】功能不可用，其余功能正常。"
    $ans = Read-Host "      是否仍继续启动？(y/n)"
    if ($ans -ne 'y') { exit 1 }
}

# ---------- 2. 检查 MySQL ----------
$Svc = Get-Service -Name "MySQL80" -ErrorAction SilentlyContinue
if ($Svc) {
    if ($Svc.Status -ne 'Running') {
        Write-Host "[MySQL] 服务未运行，尝试启动..." -ForegroundColor Yellow
        try { Start-Service MySQL80 -ErrorAction Stop; Write-Host "[MySQL] 已启动" -ForegroundColor Green }
        catch {
            Write-Host "[MySQL] 自动启动失败（需要管理员权限）。请手动：右键开始菜单 → 计算机管理 → 服务 → MySQL80 → 启动" -ForegroundColor Red
            pause; exit 1
        }
    } else { Write-Host "[MySQL] 运行中" -ForegroundColor Green }
} else {
    Write-Host "[MySQL] 未找到 MySQL80 服务，请确认 MySQL 已安装" -ForegroundColor Red
    pause; exit 1
}

# ---------- 3. 端口占用检查 ----------
foreach ($p in 9000, 5173) {
    $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if ($conn) {
        Write-Host "[跳过] 端口 $p 已有服务在跑（后端/前端可能已启动）" -ForegroundColor Yellow
    }
}

# ---------- 4. 启动后端（9000） ----------
if (-not (Get-NetTCPConnection -LocalPort 9000 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "[后端] 启动中（首次编译约 30~60 秒）..." -ForegroundColor Yellow
    $beCmd = "`$env:DEEPSEEK_API_KEY='$ApiKey'; Set-Location '$Root\backend'; .\mvnw.cmd spring-boot:run"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $beCmd -WindowStyle Minimized
    # 等待端口就绪，最多 180 秒
    $ok = $false
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Get-NetTCPConnection -LocalPort 9000 -State Listen -ErrorAction SilentlyContinue) { $ok = $true; break }
        Write-Host "." -NoNewline
    }
    if ($ok) { Write-Host ""; Write-Host "[后端] 就绪 :9000" -ForegroundColor Green }
    else { Write-Host ""; Write-Host "[后端] 180 秒内未就绪，请查看弹出的后端窗口报错" -ForegroundColor Red }
}

# ---------- 5. 启动前端（5173） ----------
if (-not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "[前端] 启动中..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npm run dev" -WindowStyle Minimized
    $ok = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) { $ok = $true; break }
    }
    if ($ok) { Write-Host "[前端] 就绪 :5173" -ForegroundColor Green }
    else { Write-Host "[前端] 30 秒内未就绪，请查看前端窗口报错" -ForegroundColor Red }
}

# ---------- 6. 打开浏览器 ----------
Write-Host ""
Write-Host "全部就绪，正在打开浏览器..." -ForegroundColor Cyan
Start-Process "http://localhost:5173"
Write-Host "关闭服务：运行 stop.ps1（或直接关掉两个最小化的窗口）"
