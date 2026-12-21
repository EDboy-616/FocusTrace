# 仅管理当前用户、当前项目的时迹登录任务。所有操作都回读计划程序的实际状态。
param(
  [ValidateSet('Read','Enable','Disable','AllowBattery','ACOnly','Unlimited','Limit')]
  [string]$Operation = 'Read',
  [Parameter(Mandatory)][string]$NodePath
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = Split-Path -Parent $PSScriptRoot
$entry = 'src\aw-importer\live.mjs'
$name = 'TimeTrace-live'
$user = [Security.Principal.WindowsIdentity]::GetCurrent()

function Read-TimeTraceTask {
  Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -EQ $name
}
function Test-TimeTraceTask($item) {
  $action = $item.Actions[0]
  $account = $item.Principal.UserId
  $trigger = $item.Triggers[0]
  $owners = @($user.Name, $user.User.Value, $env:USERNAME)
  $arguments = $action.Arguments.Trim().Trim('"').Replace('/', '\')
  return ($item.Actions.Count -eq 1 -and $item.Triggers.Count -eq 1 -and
    $item.Principal.RunLevel -eq 'Limited' -and $item.Principal.LogonType -eq 'Interactive' -and
    $account -in $owners -and $trigger.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' -and
    $trigger.Enabled -and (!$trigger.UserId -or $trigger.UserId -in $owners) -and
    $action.Execute.Trim('"') -in @('node.exe', $NodePath) -and
    (($arguments -eq $entry -and $action.WorkingDirectory -eq $root) -or
     $arguments -eq (Join-Path $root $entry)))
}
function Get-TimeTraceState {
  $item = Read-TimeTraceTask
  if (!$item -and $Operation -eq 'Enable') {
    $action = New-ScheduledTaskAction -Execute $NodePath -Argument $entry -WorkingDirectory $root
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user.Name
    $principal = New-ScheduledTaskPrincipal -UserId $user.Name -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
    $item = Read-TimeTraceTask
  }
  if (!$item) { return @{ exists = $false; startup = $false } }
  if (!(Test-TimeTraceTask $item)) { return @{ error = 'conflict' } }

  if ($Operation -eq 'Enable' -and !$item.Settings.Enabled) {
    Enable-ScheduledTask -InputObject $item | Out-Null
  } elseif ($Operation -eq 'Disable' -and $item.Settings.Enabled) {
    Disable-ScheduledTask -InputObject $item | Out-Null
  } elseif ($Operation -in @('ACOnly','AllowBattery','Unlimited','Limit')) {
    $settings = $item.Settings
    if ($Operation -in @('ACOnly','AllowBattery')) {
      $settings.DisallowStartIfOnBatteries = $Operation -eq 'ACOnly'
      $settings.StopIfGoingOnBatteries = $Operation -eq 'ACOnly'
    } else {
      $settings.ExecutionTimeLimit = if ($Operation -eq 'Unlimited') { 'PT0S' } else { 'PT72H' }
    }
    Set-ScheduledTask -TaskName $name -TaskPath '\' -Settings $settings | Out-Null
  }
  if ($Operation -ne 'Read') {
    $item = Read-TimeTraceTask
    if (!$item -or !(Test-TimeTraceTask $item)) { return @{ error = 'conflict' } }
  }
  $limit = [Xml.XmlConvert]::ToTimeSpan($item.Settings.ExecutionTimeLimit).TotalHours
  return @{
    exists = $true
    startup = $item.Settings.Enabled
    running = $item.State -eq 'Running'
    battery = !$item.Settings.DisallowStartIfOnBatteries -and !$item.Settings.StopIfGoingOnBatteries
    unlimited = $limit -eq 0
    hours = $limit
  }
}
try {
  Get-TimeTraceState | ConvertTo-Json -Compress
} catch {
  if ($_.Exception.HResult -eq -2147024891 -or $_.CategoryInfo.Category -eq 'PermissionDenied') {
    '{"error":"permission"}'
  } else {
    '{"error":"unavailable"}'
  }
}
