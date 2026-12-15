<#
  Copyright 2026 Sergey Sergeev
  SPDX-License-Identifier: Apache-2.0

  IMPORTANT! FOR
  LDAP System Configuration = Microsoft Active Directory: mail

#>

$ErrorActionPreference = 'Stop'

# === CONFIGURATION ===
$BaseDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$PhotoDir = [System.IO.Path]::GetFullPath((Join-Path $BaseDir 'photos'))

# Ищем активных пользователей с заполненными mail, telephoneNumber и thumbnailPhoto
$LdapFilter = '(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(telephoneNumber=*)(mail=*)(thumbnailPhoto=*))'
$SearchRootDn = 'LDAP://OU=Users,DC=example,DC=com'

# === MAIN SYNC ===
$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
$savedCount = 0
$unchangedCount = 0
$removedCount = 0
$skippedCount = 0
$errorCount = 0

try {
    $root = if ($SearchRootDn) {
        New-Object System.DirectoryServices.DirectoryEntry($SearchRootDn)
    } else {
        New-Object System.DirectoryServices.DirectoryEntry
    }

    $searcher = New-Object System.DirectoryServices.DirectorySearcher($root)
    $searcher.Filter = $LdapFilter
    $searcher.PageSize = 500
    [void]$searcher.PropertiesToLoad.Add('mail')
    [void]$searcher.PropertiesToLoad.Add('thumbnailPhoto')

    Write-Host "Querying Active Directory..."
    Write-Host "Target directory: $PhotoDir"
    $results = $searcher.FindAll()

    if ($null -eq $results -or $results.Count -eq 0) {
        Write-Warning "No users returned from AD. Aborting sync and cleanup to preserve existing photos."
        exit 1
    }

    if (-not (Test-Path -LiteralPath $PhotoDir)) {
        New-Item -ItemType Directory -Path $PhotoDir -Force | Out-Null
    }

    $activeFiles = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

    foreach ($entry in $results) {
        $mailProp = $entry.Properties['mail']
        $photoProp = $entry.Properties['thumbnailphoto']

        if ($null -eq $mailProp -or $mailProp.Count -eq 0) {
            $skippedCount++
            continue
        }

        $mail = $mailProp[0].ToString().Trim().ToLowerInvariant()
        if ([string]::IsNullOrWhiteSpace($mail)) {
            $skippedCount++
            continue
        }

        if ($null -eq $photoProp -or $photoProp.Count -eq 0) {
            $skippedCount++
            continue
        }

        [byte[]]$newBytes = $photoProp[0]
        if ($newBytes.Length -lt 10) {
            $skippedCount++
            continue
        }

        $fileName = "$mail.jpeg"
        [void]$activeFiles.Add($fileName)
        $filePath = Join-Path $PhotoDir $fileName

        try {
            if (Test-Path -LiteralPath $filePath) {
                [byte[]]$existingBytes = [System.IO.File]::ReadAllBytes($filePath)
                if ([System.Linq.Enumerable]::SequenceEqual($existingBytes, $newBytes)) {
                    $unchangedCount++
                    continue
                }
            }

            [System.IO.File]::WriteAllBytes($filePath, $newBytes)
            $savedCount++
        } catch {
            $errorCount++
            Write-Warning "Failed to write ${fileName}: $($_.Exception.Message)"
        }
    }

    $results.Dispose()
    $searcher.Dispose()
    $root.Dispose()

    # Cleanup stale photos of terminated/disabled users
    if ($activeFiles.Count -gt 0) {
        Get-ChildItem -LiteralPath $PhotoDir -Filter '*.jpeg' -File | ForEach-Object {
            if (-not $activeFiles.Contains($_.Name)) {
                Remove-Item -LiteralPath $_.FullName -Force
                $removedCount++
            }
        }
    }

    $stopwatch.Stop()
    $sec = [Math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
    Write-Host "Done in ${sec}s: saved/updated=$savedCount, unchanged=$unchangedCount, removed=$removedCount, skipped=$skippedCount, errors=$errorCount"
    exit 0
} catch {
    $innerMsg = if ($_.Exception.InnerException) { " ($($_.Exception.InnerException.Message))" } else { "" }
    Write-Error "LDAP Sync failed (existing photos preserved): $($_.Exception.Message)$innerMsg"
    exit 1
}
