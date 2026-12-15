#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'

# === CONFIGURATION ===
$SiteName     = "JabberPhotos"
$PhysicalPath = "C:\inetpub\JabberPhotos"
$Port         = 80
$HostHeader   = "" # e.g., "https://example.com" (leave empty if not needed)

Write-Host "=== Starting IIS Setup for $SiteName ===" -ForegroundColor Cyan

# 1. Check and install IIS URL Rewrite Module 2.1
$rewriteDll = "$env:SystemRoot\System32\inetsrv\rewrite.dll"
Write-Host "[1/4] Checking for IIS URL Rewrite module ($rewriteDll)..." -ForegroundColor Yellow

if (Test-Path $rewriteDll) {
    Write-Host "      -> URL Rewrite module is ALREADY installed. Skipping download and installation." -ForegroundColor Green
} else {
    Write-Host "      -> Module NOT found! Starting installation." -ForegroundColor Magenta
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

    $msiUrl  = "https://download.microsoft.com/download/1/2/8/128E2E22-C1B9-44A4-BE2A-5859ED1D4592/rewrite_amd64_en-US.msi"
    $msiPath = Join-Path $env:TEMP "rewrite_amd64_en-US.msi"

    Write-Host "      -> Downloading installer from Microsoft servers to $msiPath..." -ForegroundColor Cyan
    $ProgressPreference = 'Continue'
    Invoke-WebRequest -Uri $msiUrl -OutFile $msiPath
    Write-Host "      -> Installer downloaded successfully." -ForegroundColor Green

    Write-Host "      -> Installing URL Rewrite module (progress window will appear)..." -ForegroundColor Cyan
    # /qb displays a basic UI with a progress bar without requiring user prompts
    $process = Start-Process -FilePath "msiexec.exe" -ArgumentList "/i `"$msiPath`" /qb /norestart" -Wait -PassThru

    Write-Host "      -> Cleaning up temporary installer file..." -ForegroundColor Gray
    Remove-Item $msiPath -Force -ErrorAction SilentlyContinue

    if ($process.ExitCode -ne 0 -and $process.ExitCode -ne 3010) {
        throw "URL Rewrite installation failed. msiexec exit code: $($process.ExitCode)"
    }

    Write-Host "      -> Restarting IIS services (iisreset) to activate the module..." -ForegroundColor Cyan
    iisreset /noforce
    Write-Host "      -> IIS URL Rewrite Module 2.1 installed and activated!" -ForegroundColor Green
}

# 2. Create site directories
Write-Host "`n[2/4] Creating directories: $PhysicalPath and $PhysicalPath\photos..." -ForegroundColor Yellow
New-Item -ItemType Directory -Path "$PhysicalPath\photos" -Force | Out-Null
Write-Host "      -> Directories created." -ForegroundColor Green

# 3. Create web.config file (UTF-8 without BOM)
Write-Host "`n[3/4] Creating configuration file $PhysicalPath\web.config..." -ForegroundColor Yellow
$webConfigContent = @'
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <!-- Disable directory listing -->
    <directoryBrowse enabled="false" />

    <!-- Block direct web access to PowerShell script -->
    <security>
      <requestFiltering>
        <fileExtensions>
          <add fileExtension=".ps1" allowed="false" />
        </fileExtensions>
      </requestFiltering>
    </security>

    <!-- Cache static photos in browser/proxy for 1 hour -->
    <staticContent>
      <clientCache cacheControlMode="UseMaxAge" cacheControlMaxAge="01:00:00" />
    </staticContent>

    <!-- Serve photos from /photos/ at root URL or fallback to /noPhotoUser.jpeg -->
    <rewrite>
      <rules>
        <rule name="Serve Photo From Subfolder" stopProcessing="true">
          <match url="^([^/]+\.(?:jpe?g|png|webp))$" ignoreCase="true" />
          <conditions>
            <add input="{R:1}" pattern="^noPhotoUser\.jpeg$" ignoreCase="true" negate="true" />
            <add input="{DOCUMENT_ROOT}\photos\{R:1}" matchType="IsFile" />
          </conditions>
          <action type="Rewrite" url="/photos/{R:1}" />
        </rule>

        <rule name="Fallback To Default Avatar" stopProcessing="true">
          <match url="^([^/]+\.(?:jpe?g|png|webp))$" ignoreCase="true" />
          <conditions>
            <add input="{R:1}" pattern="^noPhotoUser\.jpeg$" ignoreCase="true" negate="true" />
            <add input="{DOCUMENT_ROOT}\photos\{R:1}" matchType="IsFile" negate="true" />
          </conditions>
          <action type="Rewrite" url="/noPhotoUser.jpeg" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
'@

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText("$PhysicalPath\web.config", $webConfigContent, $utf8NoBom)
Write-Host "      -> web.config written successfully." -ForegroundColor Green

# 4. Configure IIS Application Pool, Website, and NTFS permissions
Write-Host "`n[4/4] Configuring Application Pool and Website '$SiteName' in IIS..." -ForegroundColor Yellow
Import-Module WebAdministration

if (-not (Test-Path "IIS:\AppPools\$SiteName")) {
    Write-Host "      -> Creating Application Pool '$SiteName' (No Managed Code)..." -ForegroundColor Cyan
    New-WebAppPool -Name $SiteName | Out-Null
    Set-ItemProperty "IIS:\AppPools\$SiteName" -Name "managedRuntimeVersion" -Value ""
} else {
    Write-Host "      -> Application Pool '$SiteName' already exists." -ForegroundColor Gray
}

if (Test-Path "IIS:\Sites\$SiteName") {
    Write-Host "      -> Removing existing Website '$SiteName' to recreate..." -ForegroundColor Cyan
    Remove-WebSite -Name $SiteName
}

Write-Host "      -> Creating Website '$SiteName' on port $Port..." -ForegroundColor Cyan
New-WebSite -Name $SiteName -PhysicalPath $PhysicalPath -ApplicationPool $SiteName -Port $Port -HostHeader $HostHeader | Out-Null

Write-Host "      -> Granting read permissions to IIS_IUSRS..." -ForegroundColor Cyan
icacls $PhysicalPath /grant "IIS_IUSRS:(OI)(CI)RX" /T /Q | Out-Null

Write-Host "`n=== ALL DONE! ===" -ForegroundColor Green
Write-Host "Website '$SiteName' is running on port $Port." -ForegroundColor White
Write-Host "Reminder: Place the fallback image 'noPhotoUser.jpeg' in $PhysicalPath" -ForegroundColor Yellow
