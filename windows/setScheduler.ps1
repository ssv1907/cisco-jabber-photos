<#
  Copyright 2026 Sergey Sergeev
  SPDX-License-Identifier: Apache-2.0

  IMPORTANT!
  14 string -- $SyncScriptPath set Sync-JabberPhotos1.ps1 or Sync-JabberPhotos2.ps1
  22 string -- $cred set your DOMAIN
#>

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'

$TaskName = 'Sync-JabberPhotos'
$BaseDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$SyncScriptPath = [System.IO.Path]::GetFullPath((Join-Path $BaseDir 'Sync-JabberPhotos1.ps1'))

if (-not (Test-Path -LiteralPath $SyncScriptPath)) {
    Write-Error "Script not found: $SyncScriptPath"
    exit 1
}

# Prompt for domain service account credentials (DOMAIN\username)
$cred = Get-Credential -UserName 'DOMAIN\' -Message 'Enter domain account credentials for AD photo sync task'
if ($null -eq $cred) {
    Write-Warning 'Task registration cancelled by user.'
    exit 1
}

$UserName = $cred.UserName
$Password = $cred.GetNetworkCredential().Password

$action = New-ScheduledTaskAction `
    -Execute 'powershell.exe' `
    -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$SyncScriptPath`"" `
    -WorkingDirectory $BaseDir

$trigger = New-ScheduledTaskTrigger `
    -Once `
    -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Hours 1)

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Description 'Hourly sync of employee thumbnailPhoto attributes from Active Directory to IIS folder' `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -User $UserName `
    -Password $Password `
    -RunLevel Highest `
    -Force | Out-Null

Write-Host "Scheduled task '$TaskName' registered successfully for user '$UserName'."
Write-Host 'Starting initial test run...'

Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 3

$taskInfo = Get-ScheduledTaskInfo -TaskName $TaskName
Write-Host "LastRunTime: $($taskInfo.LastRunTime) | LastTaskResult: $($taskInfo.LastTaskResult) (0 = Success) | NextRunTime: $($taskInfo.NextRunTime)"
