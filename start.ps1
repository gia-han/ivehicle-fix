$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
Set-Location $root

$machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($machinePath -or $userPath) { $env:Path = "$machinePath;$userPath" }

& (Join-Path $root "scripts\setup.ps1")
if ($LASTEXITCODE -ne 0) { throw "Setup iVehicle failed." }

$npm = Get-Command npm -ErrorAction Stop

Start-Process powershell.exe -ArgumentList @(
    "-NoExit",
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-Command",
    "Set-Location '$root\backend'; & '$($npm.Source)' run dev"
)

Start-Sleep -Milliseconds 500

Start-Process powershell.exe -ArgumentList @(
    "-NoExit",
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-Command",
    "Set-Location '$root\apps\technician'; & '$($npm.Source)' run web"
)
