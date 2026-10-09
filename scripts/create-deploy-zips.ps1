$ErrorActionPreference = 'Stop'
$rootDir = 'D:\NyZen'

Write-Host '========================================='
Write-Host 'Building Fresh Deployment Packages'
Write-Host '========================================='

# 1. Backend Zip
Write-Host '[1/3] Packaging Backend...'
$backendSrc = Join-Path $rootDir 'apps\backend'
$backendZip = Join-Path $rootDir 'backend-deploy.zip'
$backendTemp = Join-Path $env:TEMP ('nyzen_backend_' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backendTemp -Force | Out-Null

$backendFolders = @('app', 'bootstrap', 'config', 'database', 'docs', 'lang', 'public', 'resources', 'routes')
foreach ($f in $backendFolders) {
    Copy-Item -Path (Join-Path $backendSrc $f) -Destination (Join-Path $backendTemp $f) -Recurse -Force
}

$storageDirs = @('app/public', 'framework/cache/data', 'framework/sessions', 'framework/views', 'logs')
foreach ($sd in $storageDirs) {
    $targetSd = Join-Path $backendTemp ('storage/' + $sd)
    New-Item -ItemType Directory -Path $targetSd -Force | Out-Null
    Set-Content -Path (Join-Path $targetSd '.gitignore') -Value "*`n!.gitignore"
}

$bootCache = Join-Path $backendTemp 'bootstrap/cache'
if (Test-Path $bootCache) {
    Get-ChildItem -Path $bootCache -Filter '*.php' | Remove-Item -Force
}

$backendFiles = @('artisan', 'composer.json', 'composer.lock', 'package.json', '.env.example', '.gitignore', 'README.md')
foreach ($rf in $backendFiles) {
    $srcFile = Join-Path $backendSrc $rf
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination (Join-Path $backendTemp $rf) -Force
    }
}

if (Test-Path $backendZip) { Remove-Item $backendZip -Force }
Compress-Archive -Path "$backendTemp\*" -DestinationPath $backendZip -CompressionLevel Optimal
Remove-Item -Path $backendTemp -Recurse -Force
$bSize = [math]::Round(((Get-Item $backendZip).Length / 1MB), 2)
Write-Host ">>> Backend Zip Ready: $backendZip ($bSize MB)"

# 2. Frontend / Landing Zip
Write-Host '[2/3] Packaging Frontend (Landing)...'
$landingSrc = Join-Path $rootDir 'apps\landing'
$landingZip = Join-Path $rootDir 'landing-deploy.zip'
$landingTemp = Join-Path $env:TEMP ('nyzen_landing_' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $landingTemp -Force | Out-Null

$landingFolders = @('app', 'public')
foreach ($f in $landingFolders) {
    Copy-Item -Path (Join-Path $landingSrc $f) -Destination (Join-Path $landingTemp $f) -Recurse -Force
}

$landingFiles = @('package.json', 'next.config.ts', 'server.js', 'tsconfig.json', 'eslint.config.mjs', '.env.example')
foreach ($rf in $landingFiles) {
    $srcFile = Join-Path $landingSrc $rf
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination (Join-Path $landingTemp $rf) -Force
    }
}

if (Test-Path $landingZip) { Remove-Item $landingZip -Force }
Compress-Archive -Path "$landingTemp\*" -DestinationPath $landingZip -CompressionLevel Optimal
Remove-Item -Path $landingTemp -Recurse -Force
$lSize = [math]::Round(((Get-Item $landingZip).Length / 1MB), 2)
Write-Host ">>> Frontend Landing Zip Ready: $landingZip ($lSize MB)"

# 3. WhatsApp Gateway Zip
Write-Host '[3/3] Packaging WhatsApp Gateway...'
$waSrc = Join-Path $rootDir 'apps\wa-gateway'
$waZip = Join-Path $rootDir 'wa-gateway-deploy.zip'
$waTemp = Join-Path $env:TEMP ('nyzen_wa_' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $waTemp -Force | Out-Null

Copy-Item -Path (Join-Path $waSrc 'src') -Destination (Join-Path $waTemp 'src') -Recurse -Force
$waFiles = @('package.json', 'package-lock.json', '.env.example', '.gitignore')
foreach ($rf in $waFiles) {
    $srcFile = Join-Path $waSrc $rf
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination (Join-Path $waTemp $rf) -Force
    }
}

if (Test-Path $waZip) { Remove-Item $waZip -Force }
Compress-Archive -Path "$waTemp\*" -DestinationPath $waZip -CompressionLevel Optimal
Remove-Item -Path $waTemp -Recurse -Force
$wSize = [math]::Round(((Get-Item $waZip).Length / 1KB), 2)
Write-Host ">>> WhatsApp Gateway Zip Ready: $waZip ($wSize KB)"

Write-Host '========================================='
Write-Host 'ALL 3 PACKAGES CREATED SUCCESSFULLY!'
Write-Host '========================================='
