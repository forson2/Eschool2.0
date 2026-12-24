# Sends Eschool from this Windows PC to your server and starts (or updates) it there.
#
#   First time (also prepares the server):
#     powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server root@YOUR.SERVER.IP -Setup
#   Every update after that:
#     powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server root@YOUR.SERVER.IP
#
# Needs .env.production in the project folder (see deploy\env.production.example and LAUNCH.md).
# Uses Windows' own ssh, scp and tar. It asks for the server password unless you set up an SSH key.
param(
    [Parameter(Mandatory = $true)][string]$Server,
    [switch]$Setup
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path '.env.production')) {
    Write-Host 'Missing .env.production in the project folder. Copy deploy\env.production.example to .env.production and fill it in (LAUNCH.md, step 3).' -ForegroundColor Red
    exit 1
}
foreach ($tool in 'ssh', 'scp', 'tar') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Host "Windows' $tool is missing. Settings > Apps > Optional features > add 'OpenSSH Client'." -ForegroundColor Red
        exit 1
    }
}

$pack = Join-Path $env:TEMP 'eschool-upload.tgz'
if (Test-Path $pack) { Remove-Item $pack -Force }
Write-Host '== packing the project (without the app, tests and local files)'
# the server builds the website and the API; it doesn't need the phone app, the tests, or anything local
tar -czf $pack `
    --exclude=node_modules --exclude=.next --exclude=.expo --exclude=.venv --exclude=__pycache__ `
    --exclude=.ruff_cache --exclude=.pytest_cache --exclude=test-results --exclude=./backups `
    --exclude=./mobile --exclude=./e2e --exclude=.env --exclude=.env.local --exclude=*.db --exclude=.secret_key `
    --exclude=./backend/app/legacy/uploads --exclude=./backend/recordings `
    -C $root .
if ($LASTEXITCODE -ne 0) { throw 'Packing failed.' }
$size = [math]::Round((Get-Item $pack).Length / 1MB, 1)
Write-Host "   $size MB"

Write-Host "== sending it to $Server"
scp $pack "${Server}:eschool-upload.tgz"
if ($LASTEXITCODE -ne 0) { throw 'Sending failed. Check the address and password, and that the server is on.' }

$steps = 'set -e; mkdir -p ~/eschool; tar -xzf ~/eschool-upload.tgz -C ~/eschool; rm -f ~/eschool-upload.tgz; cd ~/eschool; '
if ($Setup) { $steps += 'bash deploy/setup-server.sh; ' }
$steps += 'bash deploy/deploy.sh'
Write-Host '== starting it on the server (the first time takes several minutes)'
ssh $Server $steps
if ($LASTEXITCODE -ne 0) { throw 'Something went wrong on the server: read the lines above.' }
Remove-Item $pack -Force
Write-Host 'Done.' -ForegroundColor Green
