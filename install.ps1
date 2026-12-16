param(
  [switch]$Uninstall,
  [switch]$DisablePowertools,
  [switch]$RestorePowertools,
  [string]$RepoUrl = $(if ($env:VANTAGE_REPO_URL) { $env:VANTAGE_REPO_URL } else { 'https://gitee.com/lee4cloud/agy-liquid-glass.git' }),
  [string]$Ref = $(if ($env:VANTAGE_REF) { $env:VANTAGE_REF } else { 'main' }),
  [string]$ArchiveUrl = $(if ($env:VANTAGE_ARCHIVE_URL) { $env:VANTAGE_ARCHIVE_URL } else { '' })
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

if ($env:VANTAGE_UNINSTALL -eq '1') { $Uninstall = $true }
if ($env:VANTAGE_DISABLE_POWERTOOLS -eq '1') { $DisablePowertools = $true }
if ($env:VANTAGE_RESTORE_POWERTOOLS -eq '1') { $RestorePowertools = $true }

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw 'Node.js was not found in PATH. Vantage requires Node.js >= 22.13 (https://nodejs.org/).'
}

& node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)"
if ($LASTEXITCODE -ne 0) {
  $nodeVer = (& node -v) 2>$null
  throw "Detected Node.js $nodeVer, but Vantage requires Node.js >= 22.13 (https://nodejs.org/)."
}

function Find-VantageSourceDir {
  param([string]$BaseDir)
  if (Test-Path -LiteralPath (Join-Path $BaseDir 'scripts\install.mjs')) {
    return $BaseDir
  }
  foreach ($dir in (Get-ChildItem -LiteralPath $BaseDir -Directory -ErrorAction SilentlyContinue)) {
    if (Test-Path -LiteralPath (Join-Path $dir.FullName 'scripts\install.mjs')) {
      return $dir.FullName
    }
  }
  return $null
}

$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ('vantage-install-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

try {
  $srcDir = $null

  if ($ArchiveUrl) {
    Write-Host "Downloading archive: $ArchiveUrl"
    $cleanUrl = ($ArchiveUrl -split '[?#]')[0]
    $extractDir = Join-Path $tmpDir 'extract'
    New-Item -ItemType Directory -Path $extractDir -Force | Out-Null

    if ($cleanUrl -match '\.(tar\.gz|tgz)$') {
      $tarCmd = Get-Command tar -ErrorAction SilentlyContinue
      if (-not $tarCmd) {
        throw 'tar is required to extract .tar.gz archives.'
      }
      $archivePath = Join-Path $tmpDir 'source.tar.gz'
      Invoke-WebRequest -UseBasicParsing -Uri $ArchiveUrl -OutFile $archivePath
      & tar -xzf $archivePath -C $extractDir
      if ($LASTEXITCODE -ne 0) {
        throw 'Failed to extract .tar.gz archive.'
      }
    } else {
      $archivePath = Join-Path $tmpDir 'source.zip'
      Invoke-WebRequest -UseBasicParsing -Uri $ArchiveUrl -OutFile $archivePath
      Expand-Archive -LiteralPath $archivePath -DestinationPath $extractDir -Force
    }
    $srcDir = Find-VantageSourceDir -BaseDir $extractDir
  } elseif (Get-Command git -ErrorAction SilentlyContinue) {
    Write-Host "Cloning Vantage ($Ref)..."
    $repoDir = Join-Path $tmpDir 'repo'
    $prevPrompt = $env:GIT_TERMINAL_PROMPT
    $env:GIT_TERMINAL_PROMPT = '0'
    try {
      & git clone --depth 1 --branch $Ref $RepoUrl $repoDir
      if ($LASTEXITCODE -ne 0) {
        throw 'git clone failed. Check your network connection or confirm the repository is public.'
      }
    } finally {
      if ($null -eq $prevPrompt) {
        Remove-Item Env:GIT_TERMINAL_PROMPT -ErrorAction SilentlyContinue
      } else {
        $env:GIT_TERMINAL_PROMPT = $prevPrompt
      }
    }
    $srcDir = $repoDir
  } elseif ($RepoUrl -match '^https?://github\.com/([^/]+)/([^/]+?)(?:\.git)?/?$') {
    $owner = $Matches[1]
    $repo = $Matches[2]
    $ghArchive = "https://github.com/$owner/$repo/archive/refs/heads/$Ref.zip"
    Write-Host "Git not found; downloading GitHub archive..."
    $archivePath = Join-Path $tmpDir 'source.zip'
    $extractDir = Join-Path $tmpDir 'extract'
    New-Item -ItemType Directory -Path $extractDir -Force | Out-Null
    Invoke-WebRequest -UseBasicParsing -Uri $ghArchive -OutFile $archivePath
    Expand-Archive -LiteralPath $archivePath -DestinationPath $extractDir -Force
    $srcDir = Find-VantageSourceDir -BaseDir $extractDir
  } else {
    throw 'Git was not found and is required for one-line Gitee installation. Install Git or download the repo zip manually and run: node scripts/install.mjs'
  }

  if (-not $srcDir -or -not (Test-Path -LiteralPath (Join-Path $srcDir 'scripts\install.mjs'))) {
    throw 'Could not find scripts/install.mjs in the fetched source.'
  }

  $nodeArgs = @()
  if ($Uninstall) {
    $targetScript = Join-Path $srcDir 'scripts\uninstall.mjs'
    if ($RestorePowertools) { $nodeArgs += '--restore-powertools' }
    & node $targetScript @nodeArgs
    if ($LASTEXITCODE -ne 0) {
      throw "uninstall.mjs exited with code $LASTEXITCODE"
    }
    Write-Host ''
    Write-Host 'Uninstall complete. Fully quit and reopen Antigravity to finish.'
  } else {
    $targetScript = Join-Path $srcDir 'scripts\install.mjs'
    if ($DisablePowertools) { $nodeArgs += '--disable-powertools' }
    & node $targetScript @nodeArgs
    if ($LASTEXITCODE -ne 0) {
      throw "install.mjs exited with code $LASTEXITCODE"
    }
    Write-Host ''
    Write-Host 'Install complete. Fully quit and reopen Antigravity for Vantage to take effect.'
  }
} finally {
  if (Test-Path -LiteralPath $tmpDir) {
    Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
