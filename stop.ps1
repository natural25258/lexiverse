# ============================================================
# 词境 LexiVerse 本地停止：杀掉 9000/5173 端口进程
# 用法：右键"使用 PowerShell 运行"
# ============================================================
foreach ($p in 9000, 5173) {
    $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
        $conns | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
            try {
                Stop-Process -Id $_ -Force -ErrorAction Stop
                Write-Host "[停止] 端口 $p 进程 (PID $_) 已结束" -ForegroundColor Green
            } catch { Write-Host "[跳过] 端口 $p 进程 (PID $_) 结束失败：$_" -ForegroundColor Yellow }
        }
    } else {
        Write-Host "[跳过] 端口 $p 没有服务在跑" -ForegroundColor DarkGray
    }
}
Write-Host "完成。（后端是被 Java 子进程持有，若 9000 仍占用请重跑一次本脚本）"
