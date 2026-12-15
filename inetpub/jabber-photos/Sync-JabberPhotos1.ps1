<#
  Copyright 2026 Sergey Sergeev
  SPDX-License-Identifier: Apache-2.0

  IMPORTANT! FOR
  LDAP System Configuration = Microsoft Active Directory: sAMAccountName
#>

$ErrorActionPreference = 'Stop'

# === CONFIGURATION ===
$BaseDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$PhotoDir = [System.IO.Path]::GetFullPath((Join-Path $BaseDir 'photos'))

$LdapFilter = '(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(telephoneNumber=*)(sAMAccountName=*)(thumbnailPhoto=*))'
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
    [void]$searcher.PropertiesToLoad.Add('sAMAccountName')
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
        $samProp = $entry.Properties['samaccountname']
        $photoProp = $entry.Properties['thumbnailphoto']

        if ($null -eq $samProp -or $samProp.Count -eq 0) {
            $skippedCount++
            continue
        }

        $sam = $samProp[0].ToString().Trim().ToLowerInvariant()
        if ([string]::IsNullOrWhiteSpace($sam)) {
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

        $fileName = "$sam.jpeg"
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
