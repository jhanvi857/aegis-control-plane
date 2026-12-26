param(
    [string]$EnvPath = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env')
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$examplePath = Join-Path $repoRoot '.env.example'

if (-not (Test-Path -LiteralPath $EnvPath)) {
    Copy-Item -LiteralPath $examplePath -Destination $EnvPath
}

$lines = @(Get-Content -LiteralPath $EnvPath)
$values = [ordered]@{
    AEGIS_ENV = 'development'
    AEGIS_BIND_ADDR = '127.0.0.1'
    AEGIS_TLS_ENABLED = 'false'
    AEGIS_TRUSTED_PROXY_TLS_TERMINATION = 'false'
    AEGIS_ALLOW_INTERNAL_METRICS = 'true'
    POSTGRES_SSLMODE = 'disable'
    AEGIS_CORS_ALLOWED_ORIGINS = 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173'
    AEGIS_GRPC_CERT_DIR = './secrets/grpc'
    AEGIS_TLS_CERT_DIR = './secrets/tls'
}

foreach ($name in @(
    'POSTGRES_PASSWORD', 'AEGIS_ACTION_SIGNING_SECRET', 'AEGIS_AUDIT_SIGNING_SECRET',
    'AEGIS_ENCRYPTION_KEY', 'AEGIS_INGEST_TOKEN', 'AEGIS_RECOVERY_TOKEN', 'AEGIS_CHAOS_TOKEN'
)) {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $values[$name] = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

if (-not ($lines | Where-Object { $_ -match '^AEGIS_BOOTSTRAP_ADMIN_PASSWORD=\S' })) {
    $bytes = New-Object byte[] 18
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $passwordSuffix = [BitConverter]::ToString($bytes).Replace('-', '')
    $values['AEGIS_BOOTSTRAP_ADMIN_PASSWORD'] = 'AegisLocal-' + $passwordSuffix + 'aA1!'
}

foreach ($name in $values.Keys) {
    $value = [string]$values[$name]
    $pattern = '^' + [regex]::Escape($name) + '='
    $matches = @($lines | Where-Object { $_ -match $pattern })
    if ($matches.Count -gt 0) {
        $existing = ($matches | Select-Object -First 1) -replace $pattern, ''
        if ($name -in @('AEGIS_ENV', 'AEGIS_BIND_ADDR', 'AEGIS_TLS_ENABLED', 'AEGIS_TRUSTED_PROXY_TLS_TERMINATION', 'AEGIS_ALLOW_INTERNAL_METRICS', 'POSTGRES_SSLMODE', 'AEGIS_CORS_ALLOWED_ORIGINS', 'AEGIS_GRPC_CERT_DIR', 'AEGIS_TLS_CERT_DIR')) {
            $lines = @($lines | ForEach-Object { if ($_ -match $pattern) { "$name=$value" } else { $_ } })
        } elseif ([string]::IsNullOrWhiteSpace($existing)) {
            $lines = @($lines | ForEach-Object { if ($_ -match $pattern) { "$name=$value" } else { $_ } })
        }
    } else {
        $lines += "$name=$value"
    }
}

Set-Content -LiteralPath $EnvPath -Value $lines -Encoding utf8
Write-Output 'Local development settings are ready. Generated secrets and the bootstrap password were written to .env and were not printed.'
