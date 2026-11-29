param(
    [string] $AdminUser = 'postgres',
    [ValidateRange(1024, 65535)] [int] $Port = 5432
)

$ErrorActionPreference = 'Stop'
$settingsPath = Join-Path $PSScriptRoot '.env.database'
if (Test-Path -LiteralPath $settingsPath) {
    throw 'A CliNote AI database connection is already configured. The existing file was preserved.'
}
$psql = (Get-Command psql.exe).Source
$secret = Read-Host 'Existing PostgreSQL administrator password' -AsSecureString
$oldPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD','Process')
$bytes = [byte[]]::new(24)
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$appPassword = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
$env:PGPASSWORD = [Net.NetworkCredential]::new('', $secret).Password
try {
    $existing = & $psql -X -w -qAt -h 127.0.0.1 -p $Port -U $AdminUser -d postgres -c "SELECT (EXISTS (SELECT 1 FROM pg_roles WHERE rolname='clinote_app') OR EXISTS (SELECT 1 FROM pg_database WHERE datname='clinote_ai'))::int"
    if ($LASTEXITCODE -ne 0) { throw 'Administrator sign-in failed. No database or user was created.' }
    if ("$existing".Trim() -ne '0') { throw 'clinote_app or clinote_ai already exists. Neither was modified.' }

    "CREATE ROLE clinote_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$appPassword';`nCREATE DATABASE clinote_ai OWNER clinote_app;" |
        & $psql -X -w -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $Port -U $AdminUser -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not finish provisioning. Check any objects reported by PostgreSQL before retrying.' }

    [IO.File]::WriteAllText($settingsPath, "DATABASE_URL=postgresql+psycopg://clinote_app:${appPassword}@127.0.0.1:$Port/clinote_ai`n")
    $env:PGPASSWORD = $appPassword
    & $psql -X -w -qAt -h 127.0.0.1 -p $Port -U clinote_app -d clinote_ai -c 'SELECT current_database()'
    if ($LASTEXITCODE -ne 0) { throw 'The database was created, but the app login could not connect. The connection file was preserved.' }
    Write-Output 'CliNote AI database is ready. The app credentials are in the ignored .env.database file.'
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $oldPassword, 'Process')
}