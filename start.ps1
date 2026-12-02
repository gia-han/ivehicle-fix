$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
Set-Location $root

$machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($machinePath -or $userPath) { $env:Path = "$machinePath;$userPath" }

$nodeAvailable = [bool](Get-Command node -ErrorAction SilentlyContinue)
$dependenciesReady = (Test-Path (Join-Path $root "backend\node_modules")) -and
    (Test-Path (Join-Path $root "apps\technician\node_modules")) -and
    (Test-Path (Join-Path $root "backend\.env"))
if (-not $nodeAvailable -or -not $dependenciesReady) {
    & (Join-Path $root "scripts\setup.ps1")
}

$npm = Get-Command npm -ErrorAction Stop

function Test-ServiceReady([string]$url) {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
        return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
    } catch {
        return $false
    }
}

if (-not (Test-ServiceReady "http://localhost:8080/health")) {
    Start-Process powershell.exe -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command",
        "Set-Location '$root\backend'; & '$($npm.Source)' run dev"
    )
}

if (-not (Test-ServiceReady "http://localhost:8081")) {
    Start-Process powershell.exe -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command",
        "Set-Location '$root\apps\technician'; & '$($npm.Source)' run web"
    )
}

$deadline = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $deadline) {
    if ((Test-ServiceReady "http://localhost:8080/health") -and (Test-ServiceReady "http://localhost:8081")) {
        Write-Host "iVehicle backend and web are ready. Chrome debugger will open http://localhost:8081" -ForegroundColor Green
        return
    }
    Start-Sleep -Seconds 2
}

throw "Timed out waiting for iVehicle. Check the backend and Expo terminal windows for errors."
