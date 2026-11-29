# Registers the "SkiTracker Collector" task: hourly at minute 5, only while
# you're logged in (the browser needs your desktop to open a window).
# Run from this folder in PowerShell:  .\install-task.ps1
# Remove it with:  Unregister-ScheduledTask -TaskName "SkiTracker Collector"
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node).Source
if (-not (Test-Path (Join-Path $dir ".env"))) { throw "Create $dir\.env from .env.example first." }

$action = New-ScheduledTaskAction -Execute $node -Argument "`"$dir\collect.ts`"" -WorkingDirectory $dir
$start = (Get-Date).Date.AddHours((Get-Date).Hour + 1).AddMinutes(5)
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Hours 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName "SkiTracker Collector" -Description "Ski Tracker: push resort conditions pages to Supabase hourly" `
  -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host "Registered. First run at $start; then hourly. Log: $dir\collector.log"
