$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvPip = Join-Path $BackendDir ".venv\Scripts\pip.exe"

if (-not (Test-Path $VenvPython)) {
    $Py310 = Join-Path $env:LOCALAPPDATA "Programs\Python\Python310\python.exe"
    $PyCmd = if (Test-Path $Py310) { $Py310 } else { "python" }
    Write-Host "Creating Python virtual environment..."
    & $PyCmd -m venv (Join-Path $BackendDir ".venv")
    & $VenvPip install -r (Join-Path $BackendDir "requirements.txt")
}

Push-Location $BackendDir
try {
    & $VenvPython cli.py @args
} finally {
    Pop-Location
}
