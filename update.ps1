# Updates Eschool v2 from the newest eschool-v2-complete zip in Downloads, doing only what is needed:
#   - copies the new files (your .env files and databases are kept)
#   - rebuilds the website and/or the backend in Docker only if their files changed
#   - opens a second window for the app (npm install only if the app's packages changed), at the same time
# Run it from PowerShell:
#   powershell -ExecutionPolicy Bypass -File C:\Users\hp\Desktop\Danproject\eschool-v2\update.ps1
param(
  [string]$Proj = "C:\Users\hp\Desktop\Danproject\eschool-v2",
  [string]$Old  = "C:\Users\hp\Desktop\Danproject\Eschool"
)
$ErrorActionPreference = "Stop"
$started = Get-Date

$zip = Get-ChildItem "$env:USERPROFILE\Downloads\eschool-v2-complete*.zip" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $zip) { Write-Host "No eschool-v2-complete zip in Downloads - tell Claude" -ForegroundColor Red; return }
Write-Host "Using $($zip.Name) from $($zip.LastWriteTime)" -ForegroundColor Cyan

$tmp = Join-Path $env:TEMP "eschool-update"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive -LiteralPath $zip.FullName -DestinationPath $tmp -Force

# copy, and list every file that was added, changed or removed
$log = robocopy "$tmp\eschool-v2" $Proj /MIR /XD .git .vscode node_modules .next .expo .venv __pycache__ /XF update.ps1 .env .env.local *.db /FP /NJH /NJS /NDL /NP /NS /NC
# new and changed files are listed with the zip's path, removed ones with the project's path
$src = "$tmp\eschool-v2"
$changed = @($log | ForEach-Object { $_.Trim() } | Where-Object { $_ -like "$src*" -or $_ -like "$Proj*" } | ForEach-Object { if ($_ -like "$src*") { $Proj + $_.Substring($src.Length) } else { $_ } })
if (-not (Test-Path -LiteralPath (Join-Path $Proj "docker-compose.yml"))) { Write-Host "Files not updated - tell Claude" -ForegroundColor Red; return }
Write-Host "Files updated ($($changed.Count) changed)" -ForegroundColor Green

# the app's packages: installed again unless the last finished install was for exactly this package list
$lockHash = (Get-FileHash -LiteralPath "$Proj\mobile\package-lock.json").Hash
$stamp = "$Proj\mobile\node_modules\.eschool-installed"
$appPkgs = -not ((Test-Path -LiteralPath $stamp) -and ((Get-Content -LiteralPath $stamp -Raw).Trim() -eq $lockHash))

# the app, in its own window, at the same time as Docker
$appCmd = "Set-Location '$Proj\mobile'; " + $(if ($appPkgs) { "Write-Host 'Installing the app''s packages...' -ForegroundColor Cyan; npm install; if (`$LASTEXITCODE -eq 0) { Set-Content -LiteralPath '$stamp' '$lockHash' }; " } else { "Write-Host 'App packages unchanged - skipping npm install' -ForegroundColor Green; " }) + "npx expo start"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $appCmd
Write-Host "The app is starting in another window" -ForegroundColor Green

# Docker: rebuild a part when its files differ from the last build that finished (not just from the last copy,
# so a build that failed or was stopped is done again next time)
function Fingerprint($paths) {
  $files = foreach ($p in $paths) { if (Test-Path -LiteralPath $p) { Get-ChildItem -LiteralPath $p -Recurse -File -Force | Where-Object { $_.FullName -notmatch '\\(node_modules|\.next|__pycache__|\.venv|\.pytest_cache|\.ruff_cache|uploads)\\' } } }
  $text = ($files | Sort-Object FullName | ForEach-Object { "$($_.FullName)|$($_.Length)|$($_.LastWriteTimeUtc.Ticks)" }) -join "`n"
  $sha = [System.Security.Cryptography.SHA256]::Create()
  [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))).Replace("-", "")
}
$stampDir = "$env:LOCALAPPDATA\eschool-builds"
New-Item -ItemType Directory -Force -Path $stampDir | Out-Null
$parts = @{
  web = Fingerprint @("$Proj\web", "$Proj\packages", "$Proj\.dockerignore", "$Proj\docker-compose.yml")
  api = Fingerprint @("$Proj\backend", "$Proj\docker-compose.yml")
}
$services = @($parts.Keys | Where-Object { -not ((Test-Path "$stampDir\$_.txt") -and ((Get-Content "$stampDir\$_.txt" -Raw).Trim() -eq $parts[$_])) })

Set-Location $Proj
if ($services.Count) {
  Write-Host "Rebuilding: $($services -join ', ') (this can take a while)" -ForegroundColor Cyan
  docker compose build @services
  if ($LASTEXITCODE -ne 0) {
    # don't touch the running containers here: after a failed build Docker Desktop is often stuck, and swapping them hangs
    Write-Host "The build stopped with an error. Your old version is still running." -ForegroundColor Red
    Write-Host "Quit Docker Desktop (right-click the whale icon > Quit), open it again, wait until it says it's running, then run this update again (it carries on from where it stopped). If it fails again, send Claude the lines above." -ForegroundColor Red
    return
  }
  foreach ($s in $services) { Set-Content "$stampDir\$s.txt" $parts[$s] }
} else {
  Write-Host "Website and backend unchanged since the last finished build - no rebuild needed" -ForegroundColor Green
}
# Start everything. On a slow disk the database can take minutes to say it's ready (most of all right after a
# build), and Docker then refuses to start the backend: wait for the database and try again, up to 4 times.
function Wait-Db {
  for ($j = 0; $j -lt 100; $j++) {   # up to 5 minutes
    $st = docker inspect -f "{{.State.Health.Status}}" eschool-v2-db-1 2>$null
    if ($st -eq "healthy") { return $true }
    Start-Sleep 3
  }
  return $false
}
$upOk = $false
for ($try = 1; $try -le 4 -and -not $upOk; $try++) {
  docker compose up -d db | Out-Null
  if (-not (Wait-Db)) { Write-Host "The database is still starting..." -ForegroundColor Yellow }
  docker compose up -d
  if ($LASTEXITCODE -eq 0) { $upOk = $true; break }
  if ($try -eq 2) {
    # Docker Desktop sometimes can't stop an old container ("did not receive an exit event"): remove it and start again
    Write-Host "Docker couldn't swap a container - removing the old one and starting again..." -ForegroundColor Yellow
    foreach ($s in @("api", "web")) { docker compose rm -s -f $s | Out-Null }
  } else {
    Write-Host "Not started yet (the disk is busy) - trying again ($try of 4)..." -ForegroundColor Yellow
  }
  Start-Sleep 10
}
if (-not $upOk) {
  Write-Host "Docker Desktop is stuck. Quit Docker Desktop (right-click the whale icon > Quit), open it again, wait until it says it's running, then run this update again." -ForegroundColor Red
  return
}

Write-Host "Waiting for the backend..." -ForegroundColor Cyan
$ok = $false
for ($i = 0; $i -lt 200; $i++) {   # up to 10 minutes: on a slow disk the backend can take a while to start
  try { if ((Invoke-WebRequest "http://localhost:8000/api/v1/health" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { $ok = $true; break } } catch {}
  Start-Sleep 3
}
if (-not $ok) { Write-Host "Backend still not answering after 10 minutes - send Claude what this shows:" -ForegroundColor Red; docker compose ps; docker compose logs --tail 30 api; return }

# old profile photos and message files (only the first time)
$flag = "$env:LOCALAPPDATA\eschool-old-files-copied.txt"
if (-not (Test-Path $flag)) {
  if (Test-Path -LiteralPath "$Old\static\uploads\avatars") { docker compose exec -u root api mkdir -p /app/app/legacy/uploads/static; docker compose cp "$Old\static\uploads\avatars" api:/app/app/legacy/uploads/static/ }
  if (Test-Path -LiteralPath "$Old\uploads\message_files") { docker compose cp "$Old\uploads\message_files" api:/app/app/legacy/uploads/ }
  docker compose exec -u root api chown -R eschool /app/app/legacy/uploads
  Set-Content $flag (Get-Date)
}

$mins = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
Write-Host "Done in $mins minutes. Website: http://localhost:3000" -ForegroundColor Green
