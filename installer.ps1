# Ostal Plan - installation sous Windows
# Lancer depuis le dossier du projet :
#   powershell -ExecutionPolicy Bypass -File .\installer.ps1

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
Write-Host "=== Ostal Plan : installation ===" -ForegroundColor Cyan

$py = Get-Command py -ErrorAction SilentlyContinue
if ($py) { $python = "py" } else {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if (-not $py) { Write-Host "Python est introuvable (python.org, cocher 'Add to PATH')." -ForegroundColor Red; exit 1 }
    $python = "python"
}
& $python --version

if (-not (Test-Path ".venv")) {
    Write-Host "Création de l'environnement virtuel .venv ..."
    & $python -m venv .venv
}
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"

Write-Host "Vérification (tests) ..."
& $venvPy -m unittest discover -s tests
if ($LASTEXITCODE -ne 0) { Write-Host "Des tests échouent : envoie-moi le message ci-dessus." -ForegroundColor Yellow }
else { Write-Host "Tests OK." -ForegroundColor Green }

Write-Host ""
Write-Host "Installation terminée. Pour lancer : double-clic sur lancer.bat (http://localhost:5260)" -ForegroundColor Green
