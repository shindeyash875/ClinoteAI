param(
    [string] $Python = '',
    [ValidateRange(1024, 65535)] [int] $WebPort = 8082,
    [ValidateRange(1024, 65535)] [int] $ApiPort = 8002,
    [ValidateRange(1024, 65535)] [int] $DatabasePort = 55481,
    [switch] $UseExistingDatabase,
    [switch] $ManagedDatabase,
    [switch] $Live,
    [switch] $CheckOnly
)

$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$runtime = Join-Path $project '.local-demo'
$database = Join-Path $runtime 'postgres'
$passwordFile = Join-Path $runtime 'db-password'
$backend = Join-Path $project 'backend'
$frontend = Join-Path $project 'frontend'
$webOrigin = "http://localhost:$WebPort"
$restoreSettings = @{}
$databaseConfiguration = Join-Path $project '.env.database'
if (Test-Path -LiteralPath $databaseConfiguration) {
    $UseExistingDatabase = $true
}
if (!$UseExistingDatabase -and !$ManagedDatabase) {
    throw 'Run Setup-CliNoteDatabase.ps1 once to provision the ClinoteAI database.'
}

if (!$Python) {
    $localPython = Join-Path $project '.venv\Scripts\python.exe'
    $Python = if (Test-Path -LiteralPath $localPython) { $localPython } else { (Get-Command python.exe).Source }
}
$node = (Get-Command node.exe).Source
if (!$env:PSYCOPG_IMPL -and (Get-Command psql.exe -ErrorAction SilentlyContinue)) { $env:PSYCOPG_IMPL = 'python' }
if ($UseExistingDatabase) {
    if (!$env:DATABASE_URL -and !(Test-Path -LiteralPath $databaseConfiguration)) { throw 'Run Setup-CliNoteDatabase.ps1 or set DATABASE_URL first.' }
} else {
    Get-Command initdb.exe, pg_ctl.exe -ErrorAction Stop | Out-Null
}
& $Python -c 'import fastapi, alembic, psycopg, uvicorn'
if ($LASTEXITCODE -ne 0) { throw 'Install the backend dependencies in the Python environment first. See README.md.' }
if (!(Test-Path -LiteralPath (Join-Path $frontend 'node_modules/vite/bin/vite.js'))) {
    throw 'Run npm ci in the frontend directory first.'
}
$ports = @($ApiPort, $WebPort)
if (!$UseExistingDatabase) { $ports += $DatabasePort }
foreach ($port in $ports) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is in use. Stop the conflicting local service or choose a different web/database port."
    }
}

[void][IO.Directory]::CreateDirectory($runtime)
if (!$UseExistingDatabase -and !(Test-Path -LiteralPath $passwordFile)) {
    if (Test-Path -LiteralPath (Join-Path $database 'PG_VERSION')) {
        throw 'The demo database exists but its local password file is missing.'
    }
    $bytes = New-Object byte[] 24
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    [IO.File]::WriteAllText($passwordFile, $secret)
}
if (!$UseExistingDatabase -and !(Test-Path -LiteralPath (Join-Path $database 'PG_VERSION'))) {
    & initdb.exe -D $database -U clinote --auth=scram-sha-256 "--pwfile=$passwordFile" --locale=C --encoding=UTF8
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the local demo database.' }
}

$apiProcess = $null
$webProcess = $null
$dbStarted = $false
$previousDatabase = $env:DATABASE_URL
$previousOrigin = $env:APP_ORIGIN
$previousMode = $env:CLINOTE_LIVE
$previousApiPort = $env:CLINOTE_API_PORT
try {
    if (!$UseExistingDatabase) {
        & pg_ctl.exe -D $database -l (Join-Path $runtime 'postgres.log') -o "-h 127.0.0.1 -p $DatabasePort" -w start
        if ($LASTEXITCODE -ne 0) { throw 'Could not start the local demo database.' }
        $dbStarted = $true
        $password = [Uri]::EscapeDataString([IO.File]::ReadAllText($passwordFile).Trim())
        $env:DATABASE_URL = "postgresql+psycopg://clinote:${password}@127.0.0.1:$DatabasePort/postgres"
    }
    if (Test-Path -LiteralPath $databaseConfiguration) {
        $databaseLine = [IO.File]::ReadAllText($databaseConfiguration).Trim()
        if ($databaseLine -notmatch '^DATABASE_URL=(postgresql\+psycopg://.+)$') { throw 'Invalid local database configuration.' }
        $env:DATABASE_URL = $Matches[1]
    }
    if ($Live) {
        $keyFile = Join-Path $project '.env'
        if (!(Test-Path -LiteralPath $keyFile)) { throw 'Add the private provider settings to .env first.' }
        foreach ($line in Get-Content -LiteralPath $keyFile) {
            if ($line -match '^\s*(GEMINI_API_KEY|GEMINI_MODEL|SARVAM_API_KEY)\s*=\s*(.*?)\s*$') {
                $key = $Matches[1]
                if (!$restoreSettings.ContainsKey($key)) { $restoreSettings[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
                [Environment]::SetEnvironmentVariable($key, $Matches[2], 'Process')
            }
        }
        if (!$env:GEMINI_API_KEY -or $env:GEMINI_API_KEY -eq 'replace_me' -or !$env:SARVAM_API_KEY -or $env:SARVAM_API_KEY -eq 'replace_me' -or $env:GEMINI_MODEL -notmatch '^gemini-[A-Za-z0-9.-]+$') {
            throw 'Fill GEMINI_API_KEY, SARVAM_API_KEY and GEMINI_MODEL in .env first.'
        }
    }
    $env:APP_ORIGIN = $webOrigin
    $env:CLINOTE_API_PORT = "$ApiPort"
    $env:CLINOTE_LIVE = if ($Live) { '1' } else { '0' }
    Push-Location -LiteralPath $backend
    try {
        & $Python -m alembic upgrade head
        if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the CliNote AI database schema.' }
    } finally { Pop-Location }

    $apiProcess = Start-Process -FilePath $Python -ArgumentList '-m','uvicorn','main:app','--host','127.0.0.1','--port',"$ApiPort" -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $runtime 'api-error.log')
    $webProcess = Start-Process -FilePath $node -ArgumentList 'node_modules/vite/bin/vite.js','--host','localhost','--port',"$WebPort",'--strictPort' -WorkingDirectory $frontend -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $runtime 'web-error.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if ($apiProcess.HasExited -or $webProcess.HasExited) { break }
        try {
            if ((Invoke-RestMethod -Uri "$webOrigin/api/v1/health/ready" -TimeoutSec 2).status -eq 'ready') {
                $ready = $true
                break
            }
        } catch {}
        Start-Sleep -Milliseconds 350
    }
    if (!$ready) { throw 'CliNote AI did not start. Check the logs in .local-demo.' }
    Write-Output "CliNote AI is ready at $webOrigin"
    if (!$CheckOnly) {
        if ($Live) { Write-Output 'Keep this terminal open. Press Ctrl+C to stop CliNote AI.' } else { Write-Output 'Keep this terminal open. Press Ctrl+C to stop the sample workspace.' }
        while (!$apiProcess.HasExited -and !$webProcess.HasExited) { Start-Sleep -Seconds 1 }
        throw 'A CliNote AI process stopped. Check the logs in .local-demo.'
    }
}
finally {
    if ($webProcess -and !$webProcess.HasExited) { Stop-Process -Id $webProcess.Id -ErrorAction SilentlyContinue }
    if ($apiProcess -and !$apiProcess.HasExited) { Stop-Process -Id $apiProcess.Id -ErrorAction SilentlyContinue }
    if ($dbStarted) { & pg_ctl.exe -D $database -m fast -w stop }
    $env:DATABASE_URL = $previousDatabase
    $env:APP_ORIGIN = $previousOrigin
    $env:CLINOTE_LIVE = $previousMode
    $env:CLINOTE_API_PORT = $previousApiPort
    foreach ($name in $restoreSettings.Keys) { [Environment]::SetEnvironmentVariable($name, $restoreSettings[$name], 'Process') }
}
