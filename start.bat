@echo off
cd /d "C:\Users\Hype\bot-wa"
node --check index.js >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -Command "Add-Type -AssemblyName PresentationFramework; $err = (node --check index.js 2>&1 | Out-String); [System.Windows.MessageBox]::Show($err, 'J.A.R.V.I.S Error Detector', 'OK', 'Error')"
    exit /b
)
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*loop.bat*' -or $_.Name -eq 'node.exe' -or $_.Name -eq 'wscript.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
start "" /b wscript.exe run_bot.vbs