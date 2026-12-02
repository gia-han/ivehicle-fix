$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Refresh-NodePath {
    $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $user = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($machine -or $user) { $env:Path = "$machine;$user" }
}

function Find-Node {
    Refresh-NodePath
    return [bool](Get-Command node -ErrorAction SilentlyContinue)
}

if (-not (Find-Node)) {
    Write-Host "Dang cai dat Node.js LTS..."
    winget install --id OpenJS.NodeJS.LTS -e --source winget
    if ($LASTEXITCODE -ne 0) { throw "Khong the cai Node.js. Hay cai thu cong roi chay lai setup.cmd." }
    Refresh-NodePath
}

$nodeVersion = node --version
Write-Host "Node.js: $nodeVersion"

$backendEnv = Join-Path $PWD "backend\.env"
if (-not (Test-Path $backendEnv)) {
    Copy-Item "backend\.env.example" $backendEnv
}

$envText = Get-Content $backendEnv -Raw
if ($envText -match '(?m)^SESSION_SECRET\s*=\s*$') {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $secret = [Convert]::ToBase64String($bytes)
    $envText = $envText -replace '(?m)^SESSION_SECRET\s*=.*$', "SESSION_SECRET=$secret"
    Set-Content -Path $backendEnv -Value $envText -Encoding utf8
}

Push-Location backend
npm install
Pop-Location

Push-Location apps\technician
npm install
Pop-Location

Write-Host ""
Write-Host "Cai dat hoan tat. Hay chay start.cmd de mo backend va ung dung." -ForegroundColor Green
