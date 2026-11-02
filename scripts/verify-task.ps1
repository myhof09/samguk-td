# 1인 기록 검증: register (or remove) the Windows task that runs `node scripts/admin.mjs verify` every hour.
#   powershell -ExecutionPolicy Bypass -File scripts\verify-task.ps1            register (or update) the task
#   powershell -ExecutionPolicy Bypass -File scripts\verify-task.ps1 -Remove    remove it
# It runs as you, only while you are logged on (no password stored), and appends its output to
# D:\ai-game\samguk-td-private\verify.log. Needs node and git on PATH and .admin_secret.txt in the repository.
param([switch]$Remove)

$name = 'samguk-td verify'
if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "removed task '$name'"
  exit 0
}

$repo = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
$logDir = 'D:\ai-game\samguk-td-private'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'verify.log'

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c cd /d `"$repo`" && echo ==== %date% %time% >> `"$log`" && `"$node`" scripts\admin.mjs verify >> `"$log`" 2>&1"
$trigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddHours((Get-Date).Hour + 1)) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description '삼국지 TD: re-simulate the 1인 ranking candidates and mark them verified / rejected' -Force | Out-Null
Write-Output "registered task '$name': every hour from $($trigger.StartBoundary), log $log"
