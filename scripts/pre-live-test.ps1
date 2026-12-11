# Run GullyCast pre-live checks (API + UI smoke).
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/pre-live-test.ps1
#   powershell -ExecutionPolicy Bypass -File scripts/pre-live-test.ps1 -SkipE2E

param(
  [switch]$SkipE2E,
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "== GullyCast pre-live checks ==" -ForegroundColor Cyan
Write-Host "Root: $root"

if (-not $SkipBuild) {
  Write-Host "`n[1/4] Web typecheck" -ForegroundColor Yellow
  Push-Location packages\web
  npx tsc --noEmit
  Pop-Location
}

Write-Host "`n[2/4] Scoring engine tests" -ForegroundColor Yellow
npx playwright test tests/scoring.spec.ts --project=api --reporter=list

Write-Host "`n[3/4] API smoke tests" -ForegroundColor Yellow
npx playwright test tests/auth.spec.ts tests/api.spec.ts tests/stream.spec.ts --project=api --reporter=list

if (-not $SkipE2E) {
  Write-Host "`n[4/4] Full system smoke (UI + socket alignment)" -ForegroundColor Yellow
  npx playwright test tests/full-system.spec.ts --project=full --reporter=list
} else {
  Write-Host "`n[4/4] Skipped E2E (-SkipE2E)" -ForegroundColor DarkYellow
}

Write-Host "`nAll selected checks passed." -ForegroundColor Green
