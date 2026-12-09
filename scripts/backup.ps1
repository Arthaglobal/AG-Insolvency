# Backs up AG Insolvency as one dated zip: the database, the code and the git history.
# Secrets stay out of this zip: the .env files (database passwords, keys) are not copied to the cloud.
# The zip carries settings-names.txt instead (every setting, secret values blank). Keep the .env files
# yourself somewhere safe (they are on this PC in apps\api and apps\web).
#
#   powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -Destination "D:\Other folder"
#
# By default each backup goes to every cloud folder found: Google Drive (My Drive\AG Insolvency backups)
# and OneDrive (OneDrive\AG Insolvency backups); each app uploads it. With neither, it goes to
# Documents\AG Insolvency backups. The last 10 backups are kept in each.
# Works with the database on this PC's own PostgreSQL or in the project's Docker container,
# whichever apps\api\.env points at.
param(
  [string[]]$Destination,
  [int]$Keep = 10
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'

if (-not $Destination) {
  $Destination = @()
  $google = Get-PSDrive -PSProvider FileSystem | Where-Object { Test-Path (Join-Path $_.Root 'My Drive') } | Select-Object -First 1
  if ($google) { $Destination += Join-Path $google.Root 'My Drive\AG Insolvency backups' }
  if ($env:OneDrive -and (Test-Path $env:OneDrive)) { $Destination += Join-Path $env:OneDrive 'AG Insolvency backups' }
  if (-not $Destination) { $Destination = @(Join-Path $env:USERPROFILE 'Documents\AG Insolvency backups') }
}
foreach ($d in $Destination) { New-Item -ItemType Directory -Force $d | Out-Null }
$staging = Join-Path $env:TEMP "ag-insolvency-backup-$stamp"
New-Item -ItemType Directory -Force $staging | Out-Null

try {
  # 1. Database: a pg_dump of the whole "agi" database.
  $envFile = Join-Path $repo 'apps\api\.env'
  $url = (Select-String -Path $envFile -Pattern '^DATABASE_URL=' | Select-Object -First 1).Line -replace '^DATABASE_URL=', '' -replace '"', ''
  $url = $url -replace '\?.*$', ''
  $dumpFile = Join-Path $staging 'database-agi.dump'
  $pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  Write-Host 'Backing up the database...'
  if ($url -match ':5433/' -and (Get-Command docker -ErrorAction SilentlyContinue)) {
    # Docker set-up (the database runs in the project's container).
    docker compose -f (Join-Path $repo 'docker-compose.yml') exec -T db pg_dump -U postgres -d agi -Fc -f /tmp/agi-backup.dump
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump in Docker failed.' }
    $container = (docker compose -f (Join-Path $repo 'docker-compose.yml') ps -q db)
    docker cp "${container}:/tmp/agi-backup.dump" $dumpFile | Out-Null
  } elseif ($pgDump) {
    & $pgDump.FullName --format=custom --file $dumpFile --dbname $url
  } else {
    throw 'Neither PostgreSQL tools nor Docker were found, so the database cannot be backed up.'
  }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $dumpFile)) { throw 'pg_dump failed.' }

  # 2. Code and docs, without anything that can be rebuilt.
  Write-Host 'Copying the code...'
  robocopy $repo (Join-Path $staging 'ag-insolvency') /E /NFL /NDL /NJH /NJS /NP `
    /XD node_modules .next dist coverage .turbo .terraform .git `
    /XF .env .env.local .env.test .env.production .env.development .env.vrc-original *.tfvars *.pem *.key | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying the code failed (robocopy $LASTEXITCODE)." }

  # 2b. The names of the settings (not the secret values), so a restore knows what to fill in.
  $secret = '(SECRET|KEY|PASSWORD|PASS|TOKEN|CREDENTIAL|PRIVATE|DATABASE_URL)'
  $names = foreach ($f in @('apps\api\.env', 'apps\web\.env.local')) {
    $path = Join-Path $repo $f
    if (Test-Path $path) {
      "[$f]"
      foreach ($line in Get-Content $path) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
          $name = $Matches[1]; $value = $Matches[2]
          if ($name -match $secret) { "$name=   (secret: not in this backup)" } else { "$name=$value" }
        }
      }
      ''
    }
  }
  $names | Set-Content (Join-Path $staging 'settings-names.txt') -Encoding utf8

  # 3. The git history as one bundle file (the zip leaves out the hidden .git folder).
  $git = (Get-Command git -ErrorAction SilentlyContinue).Source
  if (-not $git) { throw 'git was not found, so the history cannot be backed up.' }
  Write-Host 'Bundling the git history...'
  $bundle = Join-Path $staging 'ag-insolvency.bundle'
  & $git -C $repo bundle create -q $bundle --all
  if ($LASTEXITCODE -ne 0) { throw 'git bundle failed.' }
  & $git -C $repo bundle verify -q $bundle | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'The git bundle did not verify.' }

  @"
AG Insolvency backup, $stamp

Contents
  database-agi.dump      PostgreSQL 16 dump of the "agi" database
                         (needs the agi_app role first: see infra\postgres\init.sql)
  ag-insolvency\         the code and docs (no .env files: secrets are not in this zip)
  settings-names.txt     every setting in the .env files, secret values left blank
  ag-insolvency.bundle   the git history: every branch and commit

Restore on a new PC
  1. psql: CREATE ROLE agi_app LOGIN PASSWORD 'agi_app_dev' NOSUPERUSER NOBYPASSRLS; CREATE DATABASE agi;
  2. pg_restore --no-owner --role=postgres -d agi database-agi.dump
  3. git clone ag-insolvency.bundle ag-insolvency; put back your own .env files (or rebuild them from
     settings-names.txt and apps\api\.env.example), then pnpm install
"@ | Set-Content (Join-Path $staging 'README.txt') -Encoding utf8

  $zipName = "AG-Insolvency-backup-$stamp.zip"
  $zip = Join-Path $env:TEMP $zipName
  Write-Host 'Zipping...'
  Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zip -Force

  # Refuse to upload if a secrets file slipped into the zip.
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $z = [IO.Compression.ZipFile]::OpenRead($zip)
  try {
    $leak = $z.Entries | Where-Object { $_.Name -match '^\.env($|\.)' -and $_.Name -ne '.env.example' -or $_.Name -match '\.(pem|key|tfvars)$' }
  } finally { $z.Dispose() }
  if ($leak) { Remove-Item $zip -Force; throw "Secrets file found in the zip, not uploaded: $($leak.FullName -join ', ')" }

  foreach ($d in $Destination) {
    Copy-Item $zip (Join-Path $d $zipName) -Force
    Get-ChildItem $d -Filter 'AG-Insolvency-backup-*.zip' | Sort-Object Name -Descending | Select-Object -Skip $Keep | Remove-Item -Force
    Write-Host "Saved: $(Join-Path $d $zipName)"
  }
  Remove-Item $zip -Force
} finally {
  Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
}
