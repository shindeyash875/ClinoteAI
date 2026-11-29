$ErrorActionPreference = 'Stop'
$settingsPath = Join-Path $PSScriptRoot '.env'
$allowed = @('CLINOTE_LIVE','GEMINI_API_KEY','GEMINI_MODEL','SARVAM_API_KEY','DATABASE_URL','APP_ORIGIN')
if (Test-Path -LiteralPath $settingsPath) {
    foreach ($line in Get-Content -LiteralPath $settingsPath) {
        if (!$line.Trim() -or $line.TrimStart().StartsWith('#')) { continue }
        if ($line -notmatch '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$' -or $Matches[1] -notin $allowed) {
            throw 'Invalid setting in .env. Use the variable names in .env.example.'
        }
        if ([Environment]::GetEnvironmentVariable($Matches[1], 'Process')) { continue }
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
}
if (!$env:DATABASE_URL) { throw 'Set DATABASE_URL for the local PostgreSQL database before starting.' }
Push-Location -LiteralPath (Join-Path $PSScriptRoot 'backend')
try {
    python -m alembic upgrade head
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    python -m uvicorn main:app --host 127.0.0.1 --port 8000
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
