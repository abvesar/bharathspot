$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$SoakScript = Join-Path $BackendDir "tests\soak_overnight.py"

if (-not (Test-Path $VenvPython)) {
    throw "Python .venv not found in $BackendDir. Run scripts\start-app.ps1 first."
}

& $VenvPython -u $SoakScript @args
