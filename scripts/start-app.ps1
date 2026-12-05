$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvPip = Join-Path $BackendDir ".venv\Scripts\pip.exe"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"

if (-not (Test-Path $VenvPython)) {
    $Py310 = Join-Path $env:LOCALAPPDATA "Programs\Python\Python310\python.exe"
    $PyCmd = if (Test-Path $Py310) { $Py310 } else { "python" }
    Write-Host "Creating Python virtual environment..."
    & $PyCmd -m venv (Join-Path $BackendDir ".venv")
    & $VenvPip install -r (Join-Path $BackendDir "requirements.txt")
}

if (-not (Test-Path (Join-Path $FrontendDir "dist\index.html"))) {
    Write-Host "Installing frontend packages and building UI bundle..."
    npm --prefix $FrontendDir install
    npm --prefix $FrontendDir run build
}

Write-Host "Starting Spot Cost Optimizer at http://127.0.0.1:8000 ..."
Push-Location $BackendDir
try {
    & $VenvUvicorn app.main:app --host 127.0.0.1 --port 8000
} finally {
    Pop-Location
}
