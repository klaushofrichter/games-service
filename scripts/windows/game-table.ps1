<#
.SYNOPSIS
  Game Table on a Windows 11 computer, without the Game Table service (D-255).

.DESCRIPTION
  Downloads games-service, extra-games, minor-games, synth-game, ge150pro-game and smartbox-game (and the private game repositories you name) from GitHub, installs what
  they need to run, and starts a Table Host on this computer. The board opens in the browser; players join with
  their phones on the same WiFi by the QR code. Without the service there are no remote players, watchers or
  invites, but any number of players here.

  Needed, and installed into the install folder when missing (no administrator rights, nothing system-wide):
    - Node.js 26 or later (a Node 26 already on the PATH is used as it is)
    - GitHub CLI (gh), only when you name private repositories: it signs you in to GitHub in the browser
  Git is not needed: the code comes as zip archives of each repository's production branch.

  Private games without GitHub: a game key (D-362; docs/install/private-games.md). Ask Klaus Hofrichter, who runs
  Game Table, for one. With a key the script downloads released packages of the private games from
  games.skylar.technology instead of asking for repositories and signing in to GitHub, and every later start brings
  newer versions. Games downloaded with a key keep working after it expires, offline too.
    game-table.cmd download-games -GameKey gtk_... -SaveGameKey     download once, keep the key, no table
    game-table.cmd                                                  start; with a saved key, updates first
    game-table.cmd installed-games -Json                            what is installed (no network)
  The game-key work is done by games-service's own starter (scripts\package\launch.ts, the one the installed package
  runs), which this script runs with node: -Command, the game-key options and --json go to it as given, with
  --home set to -InstallDir and --branch to -Branch, and its exit code is this script's. The environment (GAME_KEY,
  GAME_KEY_SERVICE_URL) reaches it unchanged. The packages' spellings work too: --game-key, --game-key-file,
  --save-game-key, --forget-game-key, --json, --no-update, --repos, --branch, --help.

  Exit codes of download-games and installed-games (the starter's):
    0 ok, 1 a wrong option or no game key, 3 the key was refused (wrong, expired or revoked), 4 the service can't be
    reached or a package failed, 5 nothing is installed. Installed games are never removed by a refused key.
    game-table.cmd waits for a key press after a failure only when a person started it: never for these two
    commands, in CI, or with GAME_TABLE_NO_PAUSE set.

.PARAMETER Command
  download-games: download the packages the game key covers, then stop (no table). installed-games: list the
  installed packages with their games and versions, then stop. Without it: start the table.
.PARAMETER GameKey
  The game key (it starts with gtk_). Without it: -GameKeyFile, then the environment variable GAME_KEY, then the key
  saved with -SaveGameKey (in the install folder, file game-key).
.PARAMETER GameKeyFile
  A file holding the game key (its first line that isn't empty or a # comment).
.PARAMETER SaveGameKey
  Keep the game key for later starts (readable by you only). Not kept if the service refuses it.
.PARAMETER ForgetGameKey
  Delete the saved game key, and stop. The games it downloaded stay.
.PARAMETER Json
  With download-games or installed-games: one JSON object on stdout and nothing else (progress goes to stderr).

  Install and start (PowerShell):
    irm https://raw.githubusercontent.com/klaushofrichter/games-service/production/scripts/windows/game-table.ps1 -OutFile $env:TEMP\game-table.ps1
    powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\game-table.ps1
  Afterwards: the "Game Table" shortcut on the desktop, or %LOCALAPPDATA%\GameTable\game-table.cmd.

.PARAMETER Repos
  The private game repositories, as owner/name or name (owner klaushofrichter), separated by spaces or commas.
  Given, the script does not ask; "-" or "none" means none. Not given, it asks and offers the names it saved last time.
.PARAMETER Branch
  The branch of every repository (default production: what tables play).
.PARAMETER InstallDir
  Where everything goes (default %LOCALAPPDATA%\GameTable).
.PARAMETER Port
  The table's port (default 8080).
.PARAMETER NoUpdate
  Start what was downloaded last time, without downloading.
.PARAMETER NoOpen
  Don't open the board in the browser.
.PARAMETER NoShortcut
  Don't create the desktop shortcut.
.PARAMETER SignIn
  Download every repository through GitHub sign-in (the GitHub CLI, or GH_TOKEN), the public ones too.
.PARAMETER SmokeTest
  For the automated test: start the table, check that it answers and lists the games in -ExpectGames, stop it.
.PARAMETER ExpectGames
  With -SmokeTest: game ids that must be on the table.
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)][string]$Command = "",
  [string[]]$Repos,
  [string]$Branch = "production",
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "GameTable"),
  [int]$Port = 8080,
  [switch]$NoUpdate,
  [switch]$NoOpen,
  [switch]$NoShortcut,
  [switch]$SignIn,
  [switch]$SmokeTest,
  [string[]]$ExpectGames = @(),
  [string]$GameKey,
  [string]$GameKeyFile,
  [switch]$SaveGameKey,
  [switch]$ForgetGameKey,
  [switch]$Json,
  # The packages' spellings (--game-key gtk_..., --json): what PowerShell doesn't bind by itself lands here (D-362).
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest = @()
)

# Windows PowerShell 5.1 (Windows 11's own) and PowerShell 7 alike: no newer syntax below.
Set-StrictMode -Version 1
# powershell -File passes "a,b" as one string, not a list.
$ExpectGames = @($ExpectGames | ForEach-Object { $_ -split "," } | Where-Object { $_ -ne "" })
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue" # Invoke-WebRequest is many times slower with its progress bar
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

Add-Type -AssemblyName System.IO.Compression.FileSystem
# The packages' spellings (D-362), so one command line works with game-table.cmd from either install: --game-key,
# --game-key-file, --save-game-key, --forget-game-key, --json, --no-update, --repos, --branch, --help.
# A wrong command line: said on stderr, as the starter says it, so stdout stays empty for -Json (D-368). -Json may come
# after the wrong option, so it is not known yet here.
function Stop-Usage([string]$Text) { [Console]::Error.WriteLine($Text); exit 1 }
$reposGiven = $PSBoundParameters.ContainsKey("Repos")
for ($i = 0; $i -lt $Rest.Count; $i++) {
  $arg = $Rest[$i]
  $inline = $null
  if ($arg -match "^(-{1,2}[^=]+)=(.*)$") { $arg = $Matches[1]; $inline = $Matches[2] }
  $name = ($arg -replace "^-+", "").ToLowerInvariant() -replace "-", ""
  $takeValue = {
    if ($null -ne $inline) { return $inline }
    if ($i + 1 -ge $Rest.Count) { Stop-Usage "$arg needs a value" }
    $script:i++
    return $Rest[$script:i]
  }
  switch ($name) {
    "gamekey" { $GameKey = & $takeValue }
    "gamekeyfile" { $GameKeyFile = & $takeValue }
    "savegamekey" { $SaveGameKey = $true }
    "forgetgamekey" { $ForgetGameKey = $true }
    "json" { $Json = $true }
    "noupdate" { $NoUpdate = $true }
    "noopen" { $NoOpen = $true }
    "repos" { $Repos = @(& $takeValue); $reposGiven = $true }
    "branch" { $Branch = & $takeValue }
    { $_ -in "help", "h", "?" } { Get-Help $PSCommandPath -Full; exit 0 }
    default { Stop-Usage "unknown option $($Rest[$i]) (see: Get-Help $PSCommandPath -Full)" }
  }
}
$Command = $Command.ToLowerInvariant()
if (@("", "download-games", "installed-games") -notcontains $Command) { Stop-Usage "unknown command $Command (download-games, installed-games, or none to start the table)" }
if ($Json -and -not $Command) { Stop-Usage "-Json goes with download-games or installed-games" }

$Owner = "klaushofrichter"
$PublicRepos = @("$Owner/games-service", "$Owner/extra-games", "$Owner/minor-games", "$Owner/synth-game", "$Owner/ge150pro-game", "$Owner/smartbox-game")
$NodeMajor = 26

# With -Json, stdout is the starter's JSON only: this script's own words go to stderr.
function Say([string]$Text) { if ($Json) { [Console]::Error.WriteLine($Text) } else { Write-Host $Text } }
function Note([string]$Text) { if ($Json) { [Console]::Error.WriteLine($Text) } else { Write-Host $Text -ForegroundColor Yellow } }
function Fail([string]$Text) {
  if ($Json) { [Console]::Error.WriteLine($Text); exit 1 }
  Write-Host ""
  Write-Host $Text -ForegroundColor Red
  exit 1
}

if (-not [Environment]::Is64BitOperatingSystem) { Fail "Game Table needs 64-bit Windows." }
$arch = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) { $arch = $env:PROCESSOR_ARCHITEW6432 }
$isArm = $arch -eq "ARM64"
if ([Environment]::OSVersion.Version.Build -lt 22000) { Note "This is not Windows 11; the script is tested on Windows 11 and Windows Server 2022/2025." }

$Tools = Join-Path $InstallDir "tools"
$RepoRoot = Join-Path $InstallDir "repos"
$Tmp = Join-Path $InstallDir "tmp"
$DataDir = Join-Path $InstallDir "data"
foreach ($d in @($InstallDir, $Tools, $RepoRoot, $DataDir)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }

# --- Game keys (D-362) -------------------------------------------------------------------------------------------
$SavedKey = Join-Path $InstallDir "game-key"
if ($ForgetGameKey) {
  if (Test-Path $SavedKey) { Remove-Item -Force $SavedKey; Say "The saved game key is deleted ($SavedKey). The games it downloaded stay installed." }
  else { Say "No game key was saved." }
  exit 0
}
$keyKnown = [bool]($GameKey -or $GameKeyFile -or $env:GAME_KEY -or (Test-Path $SavedKey))

# The packages installed with a game key: repos\<owner>\<name>\games beside repos\<owner>\<name>.json saying
# "via": "game-key" (the starter's layout, the same as the installed package's).
function Get-KeyPackages {
  $out = @()
  foreach ($o in @(Get-ChildItem -Path $RepoRoot -Directory -ErrorAction SilentlyContinue)) {
    foreach ($f in @(Get-ChildItem -Path $o.FullName -Filter "*.json" -File -ErrorAction SilentlyContinue)) {
      $dir = Join-Path $o.FullName $f.BaseName
      if (-not (Test-Path (Join-Path $dir "games"))) { continue }
      try { $info = Get-Content -Raw $f.FullName | ConvertFrom-Json } catch { continue }
      if ($info.via -eq "game-key") { $out += [pscustomobject]@{ Info = $info; Dir = $dir } }
    }
  }
  return $out
}

# A time from the starter's JSON as it wrote it (ISO, UTC): PowerShell 7's ConvertFrom-Json makes a date of it.
function Get-Iso($v) { if ($v -is [datetime]) { return $v.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") } return "$v" }

# The starter's arguments for the game key, as given here.
$keyArgs = @()
if ($GameKey) { $keyArgs += @("--game-key", $GameKey) }
if ($GameKeyFile) { $keyArgs += @("--game-key-file", $GameKeyFile) }
if ($SaveGameKey) { $keyArgs += "--save-game-key" }

function Get-Url([string]$Url, [string]$OutFile, [hashtable]$Headers) {
  if (-not $Headers) { $Headers = @{} }
  $Headers["User-Agent"] = "game-table-windows"
  for ($i = 1; $i -le 3; $i++) {
    try {
      Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $OutFile -Headers $Headers
      return
    } catch {
      $status = $null
      if ($_.Exception.PSObject.Properties["Response"] -and $_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
      if ($status -eq 401 -or $status -eq 403 -or $status -eq 404 -or $i -eq 3) { throw }
      Start-Sleep -Seconds (2 * $i)
    }
  }
}

function Get-Json([string]$Url) {
  return Invoke-RestMethod -UseBasicParsing -Uri $Url -Headers @{ "User-Agent" = "game-table-windows" }
}

function Test-Sha256([string]$File, [string]$Expected) {
  $actual = (Get-FileHash -Algorithm SHA256 -Path $File).Hash.ToLowerInvariant()
  if ($actual -ne $Expected.ToLowerInvariant()) { Fail "Checksum mismatch for $(Split-Path -Leaf $File): the download is damaged or not the published file." }
}

# Unpacks a zip that holds one top folder into $Target (replacing it); returns the top folder's name.
# A repository's folder: repos\<name> for klaushofrichter's (games-service must stay at repos\games-service), and
# repos\<owner>\<name> for anyone else's, so two owners' repositories of the same name don't overwrite each other.
function Get-RepoFolder([string]$Repo) {
  $parts = $Repo.Split("/")
  if ($parts[0] -eq $Owner) { return (Join-Path $RepoRoot $parts[1]) }
  return (Join-Path (Join-Path $RepoRoot $parts[0]) $parts[1])
}

function Expand-Single([string]$Zip, [string]$Target) {
  if (Test-Path $Tmp) { Remove-Item -Recurse -Force $Tmp }
  New-Item -ItemType Directory -Force -Path $Tmp | Out-Null
  [IO.Compression.ZipFile]::ExtractToDirectory($Zip, $Tmp)
  $top = @(Get-ChildItem -Path $Tmp -Directory)
  if ($top.Count -ne 1) { Fail "Unexpected archive layout in $(Split-Path -Leaf $Zip)." }
  if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Target) | Out-Null
  Move-Item -Path $top[0].FullName -Destination $Target
  Remove-Item -Recurse -Force $Tmp
  return $top[0].Name
}

# Runs a program; with -Quiet its output is dropped. Errors on stderr don't stop the script (Windows PowerShell 5.1
# turns a redirected stderr line into a terminating error otherwise); the caller checks $LASTEXITCODE.
function Invoke-Native([string]$Exe, [string[]]$ArgList, [switch]$Quiet) {
  $saved = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    if ($Quiet) { & $Exe @ArgList *> $null } else { & $Exe @ArgList 2> $null }
  } finally { $ErrorActionPreference = $saved }
}

function Get-NodeVersion([string]$Exe) {
  try {
    $v = Invoke-Native $Exe @("-p", "process.versions.node")
    if ($LASTEXITCODE -eq 0 -and $v) { return [version]("$v".Trim()) }
  } catch { }
  return $null
}

# Node.js: one on the PATH when it is new enough, else our own copy in tools\node (downloaded, checksum checked).
function Initialize-Node {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd) {
    $v = Get-NodeVersion $cmd.Source
    if ($v -and $v.Major -ge $NodeMajor) {
      Say "Node.js $v (on the PATH)"
      return (Split-Path -Parent $cmd.Source)
    }
    if ($v) { Say "Node.js $v on the PATH is too old; Game Table uses its own Node.js $NodeMajor." }
  }
  $dir = Join-Path $Tools "node"
  $exe = Join-Path $dir "node.exe"
  $v = $null
  if (Test-Path $exe) { $v = Get-NodeVersion $exe }
  if ($v -and $v.Major -ge $NodeMajor -and $NoUpdate) {
    Say "Node.js $v (Game Table's own)"
    return $dir
  }
  $platform = "win-x64"
  if ($isArm) { $platform = "win-arm64" }
  try {
    $releases = Get-Json "https://nodejs.org/dist/index.json"
  } catch {
    if ($v -and $v.Major -ge $NodeMajor) { Note "nodejs.org can't be reached; using Node.js $v as it is."; return $dir }
    Fail "Node.js $NodeMajor is needed and nodejs.org can't be reached: $($_.Exception.Message)"
  }
  $release = $releases | Where-Object { $_.version -like "v$NodeMajor.*" -and $_.files -contains "$platform-zip" } | Select-Object -First 1
  if (-not $release) { Fail "nodejs.org lists no Node.js $NodeMajor for $platform." }
  $version = $release.version
  if ($v -and ("v$v" -eq $version)) {
    Say "Node.js $v (Game Table's own)"
    return $dir
  }
  Say "Installing Node.js $version into $dir ..."
  $name = "node-$version-$platform"
  $zip = Join-Path $InstallDir "$name.zip"
  $sums = Join-Path $InstallDir "node-SHASUMS256.txt"
  Get-Url "https://nodejs.org/dist/$version/$name.zip" $zip
  Get-Url "https://nodejs.org/dist/$version/SHASUMS256.txt" $sums
  $line = Get-Content $sums | Where-Object { $_ -match "^([0-9a-f]{64})\s+$([regex]::Escape("$name.zip"))$" } | Select-Object -First 1
  if (-not $line) { Fail "SHASUMS256.txt has no line for $name.zip." }
  Test-Sha256 $zip ($line.Substring(0, 64))
  Expand-Single $zip $dir | Out-Null
  Remove-Item -Force $zip, $sums
  $v = Get-NodeVersion $exe
  if (-not $v) { Fail "The Node.js just installed in $dir does not start." }
  return $dir
}

# GitHub CLI: one on the PATH, else our own copy in tools\gh (downloaded from its latest release, checksum checked).
function Initialize-Gh {
  $cmd = Get-Command gh.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $exe = Join-Path $Tools "gh\bin\gh.exe"
  if (Test-Path $exe) { return $exe }
  $ghArch = "amd64"
  if ($isArm) { $ghArch = "arm64" }
  Say "Installing the GitHub CLI into $(Join-Path $Tools 'gh') ..."
  # The newest version from the release page's redirect, not the API: anonymous API calls are limited per address.
  $req = [Net.HttpWebRequest]::Create("https://github.com/cli/cli/releases/latest")
  $req.AllowAutoRedirect = $false
  $req.UserAgent = "game-table-windows"
  $resp = $req.GetResponse()
  $location = $resp.Headers["Location"]
  $resp.Close()
  if ("$location" -notmatch "/tag/v(\d+\.\d+\.\d+)$") { Fail "The GitHub CLI's latest release can't be found." }
  $tag = $Matches[1]
  $assetName = "gh_${tag}_windows_$ghArch.zip"
  $zip = Join-Path $InstallDir $assetName
  $sums = Join-Path $InstallDir "gh_${tag}_checksums.txt"
  Get-Url "https://github.com/cli/cli/releases/download/v$tag/$assetName" $zip
  Get-Url "https://github.com/cli/cli/releases/download/v$tag/gh_${tag}_checksums.txt" $sums
  $line = Get-Content $sums | Where-Object { $_ -match "^([0-9a-f]{64})\s+$([regex]::Escape($assetName))$" } | Select-Object -First 1
  if (-not $line) { Fail "The GitHub CLI's checksums have no line for $assetName." }
  Test-Sha256 $zip ($line.Substring(0, 64))
  $dir = Join-Path $Tools "gh"
  if (Test-Path $Tmp) { Remove-Item -Recurse -Force $Tmp }
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $Tmp) # this zip has bin\ at its top, no single folder
  if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
  Move-Item -Path $Tmp -Destination $dir
  Remove-Item -Force $zip, $sums
  if (-not (Test-Path $exe)) { Fail "The GitHub CLI was unpacked, but $exe is not there." }
  return $exe
}

# A token for private repositories: the GitHub CLI's, signing in in the browser if needed (GH_TOKEN, if set, instead
# of signing in: the automated test).
function Get-GitHubToken {
  $gh = Initialize-Gh
  $v = Invoke-Native $gh @("--version")
  if ($LASTEXITCODE -ne 0) { Fail "The GitHub CLI ($gh) does not start." }
  Say "$(@($v)[0])"
  if ($env:GH_TOKEN) { return $env:GH_TOKEN }
  Invoke-Native $gh @("auth", "status", "--hostname", "github.com") -Quiet
  if ($LASTEXITCODE -ne 0) {
    Say ""
    Say "Sign in to GitHub, so the private repositories can be downloaded. The GitHub CLI shows a code and opens"
    Say "the browser; enter the code there."
    # ssh without a key: Game Table runs no git, so gh is not asked to set up git's credentials (git isn't needed).
    & $gh auth login --hostname github.com --git-protocol ssh --skip-ssh-key --web
    if ($LASTEXITCODE -ne 0) { Fail "GitHub sign-in did not finish. Start the script again to retry, or answer '-' for no private repositories." }
  }
  $t = Invoke-Native $gh @("auth", "token", "--hostname", "github.com")
  if ($LASTEXITCODE -ne 0 -or -not $t) { Fail "The GitHub CLI is signed in but gives no token." }
  return "$t".Trim()
}

function ConvertTo-RepoName([string]$Text) {
  $t = $Text.Trim() -replace "^https?://github\.com/", "" -replace "\.git$", "" -replace "/+$", ""
  if ($t -notmatch "/") { $t = "$Owner/$t" }
  if ($t -notmatch "^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$") { Fail "'$Text' is not a repository name (owner/name or name)." }
  return $t
}

# --- Which private repositories ----------------------------------------------------------------------------------
$saved = Join-Path $InstallDir "private-repos.txt"
$known = @()
if (Test-Path $saved) { $known = @(Get-Content $saved | Where-Object { $_.Trim() -ne "" }) }
$answer = $null
$asked = $false
$keyPackages = @(Get-KeyPackages)
if ($Command) {
  $answer = "" # the commands need games-service only
} elseif ($reposGiven) {
  $answer = ($Repos -join " ")
} elseif ($keyKnown -or $keyPackages.Count -gt 0) {
  $answer = "" # private games come with the game key: no question, no GitHub sign-in (--repos still adds some)
} elseif ($NoUpdate) {
  $answer = ($known -join " ")
} else {
  Say ""
  Say "Private game repositories: type the names of those your GitHub account can read, e.g. my-game or"
  Say "$Owner/my-game, separated by spaces or commas."
  if ($known.Count -gt 0) {
    Say "Last time: $($known -join ', '). Press Enter to keep them, or type '-' for none."
  } else {
    Say "Press Enter for none (only the public games)."
  }
  $answer = Read-Host "Repositories"
  if ($answer.Trim() -eq "" -and $known.Count -gt 0) { $answer = ($known -join " ") }
  $asked = $true
}
$private = @()
if ($answer -and $answer.Trim() -ne "-" -and $answer.Trim() -ne "none") {
  foreach ($p in ($answer -split "[\s,;]+")) {
    if ($p -eq "" -or $p -eq "-" -or $p -eq "none") { continue }
    $r = ConvertTo-RepoName $p
    $byKey = @($keyPackages | Where-Object { $_.Info.repository -eq $r })
    if ($byKey.Count -gt 0) { continue } # installed with the game key: stays as it is
    if (($PublicRepos + $private) -notcontains $r) { $private += $r }
  }
}
# Saved only when asked: -Repos for one start keeps the saved list, as the packages' starter does (D-270).
if ($asked) { [IO.File]::WriteAllLines($saved, [string[]]$private) }

# --- Tools -------------------------------------------------------------------------------------------------------
$nodeDir = Initialize-Node
$env:PATH = "$nodeDir;$env:PATH" # npm and its scripts find this node first
$nodeExe = Join-Path $nodeDir "node.exe"
$npm = Join-Path $nodeDir "npm.cmd"
if (-not (Test-Path $npm)) { Fail "npm is missing beside $nodeExe." }

# --- Download ----------------------------------------------------------------------------------------------------
$token = $null
if (($private.Count -gt 0 -or $SignIn) -and -not $NoUpdate) { $token = Get-GitHubToken }
$all = @($PublicRepos + $private)
if ($Command) { $all = @($PublicRepos[0]) } # download-games and installed-games run games-service's starter only
$have = @()
foreach ($r in $all) {
  $name = $r.Split("/")[1]
  $target = Get-RepoFolder $r
  if ($NoUpdate) {
    if (Test-Path $target) { $have += $r } else { Note "$r was never downloaded; start without -NoUpdate." }
    continue
  }
  $zip = Join-Path $InstallDir "$name.zip"
  try {
    # With a token through the API (the folder is owner-name-commit); without one from codeload (name-branch), which
    # anonymous API limits don't count.
    if ($token) {
      Get-Url "https://api.github.com/repos/$r/zipball/$Branch" $zip @{ "Accept" = "application/vnd.github+json"; "Authorization" = "Bearer $token" }
    } else {
      Get-Url "https://codeload.github.com/$r/zip/refs/heads/$Branch" $zip
    }
    $top = Expand-Single $zip $target
    Remove-Item -Force $zip
    $commit = "latest"
    if ($token) { $commit = ($top -split "-")[-1] }
    Set-Content -Path "$target.commit" -Value $commit -Encoding ASCII
    Say "$r ($Branch) at $commit"
    $have += $r
  } catch {
    if (Test-Path $zip) { Remove-Item -Force $zip }
    $why = $_.Exception.Message
    if (Test-Path $target) {
      Note "$r could not be downloaded ($why); using the copy from last time."
      $have += $r
    } elseif ($r -eq $PublicRepos[0]) {
      Fail "games-service could not be downloaded: $why"
    } else {
      Note "$r could not be downloaded ($why): no access with this GitHub account, no branch $Branch, or no network. Its games are left out."
    }
  }
}

# --- Install -----------------------------------------------------------------------------------------------------
$gs = Join-Path $RepoRoot "games-service"
$lockHash = (Get-FileHash -Algorithm SHA256 -Path (Join-Path $gs "package-lock.json")).Hash
$stamp = Join-Path $gs "node_modules\.game-table-lock"
if (-not (Test-Path $stamp) -or (Get-Content $stamp) -ne $lockHash) {
  Say "Installing games-service's runtime packages (npm ci --omit=dev) ..."
  Push-Location $gs
  try {
    if ($Json) { & $npm ci --omit=dev --no-audit --no-fund --loglevel=error *> $null } else { & $npm ci --omit=dev --no-audit --no-fund --loglevel=error }
    if ($LASTEXITCODE -ne 0) { Fail "npm ci failed (exit $LASTEXITCODE)." }
  } finally { Pop-Location }
  Set-Content -Path $stamp -Value $lockHash -Encoding ASCII
}

# --- Game keys: games-service's starter does the work (D-362) -----------------------------------------------------
$launch = Join-Path $gs "scripts\package\launch.ts"
# Runs the starter with these arguments, the install folder as its home and this start's branch, and returns its exit
# code. A process of its own on this console: its stdout and stderr go straight through, untouched by PowerShell (with
# --json, stdout is exactly its JSON), and it gets this environment (GAME_KEY, GAME_KEY_SERVICE_URL) as it is.
function ConvertTo-Arg([string]$A) { return '"' + ($A -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }
function Invoke-Starter([string[]]$ArgList) {
  if (-not (Test-Path $launch)) { Fail "This games-service has no game keys yet ($launch is missing); start without -NoUpdate to update it." }
  $all = @($launch) + $ArgList + @("--home", $InstallDir, "--branch", $Branch)
  $p = Start-Process -FilePath $nodeExe -ArgumentList (($all | ForEach-Object { ConvertTo-Arg $_ }) -join " ") -WorkingDirectory $gs -NoNewWindow -PassThru
  $null = $p.Handle # (Windows PowerShell 5.1 forgets the exit code of a process whose handle was never asked for)
  $p.WaitForExit()
  return $p.ExitCode
}
if ($Command) {
  $cmdArgs = @($Command) + $keyArgs
  if ($Json) { $cmdArgs += "--json" }
  exit (Invoke-Starter $cmdArgs)
}
if ($keyKnown -and -not $NoUpdate) {
  Say ""
  if (Test-Path $launch) {
    $rc = Invoke-Starter (@("download-games") + $keyArgs)
    # 3 refused, 4 unreachable, 5 nothing: the table starts anyway, with what is installed (the starter said why).
    if ($rc -ne 0) { Note "No new private games were downloaded (exit $rc); the table starts with the games installed before." }
  } else {
    Note "This games-service has no game keys yet; the table starts with the games installed before."
  }
  $keyPackages = @(Get-KeyPackages)
}
foreach ($p in $keyPackages) {
  $i = $p.Info
  $gamesLine = (@($i.games) | ForEach-Object { "$($_.id) $($_.version)" }) -join ", "
  $short = "$($i.commit)"
  if ($short.Length -gt 7) { $short = $short.Substring(0, 7) }
  Say "$($i.repository) ($($i.branch), commit $short): $gamesLine - installed package from $(([uri]$i.service).Authority) (game key), downloaded $(Get-Iso $i.downloaded); not from the live GitHub sources"
}

# The newest copy of this script and its starter, for the shortcut and the next start.
$self = Join-Path $InstallDir "game-table.ps1"
$fresh = Join-Path $gs "scripts\windows\game-table.ps1"
if (Test-Path $fresh) { Copy-Item -Force $fresh $self }
elseif ($PSCommandPath -and ($PSCommandPath -ne $self)) { Copy-Item -Force $PSCommandPath $self }
$starter = Join-Path $InstallDir "game-table.cmd"
Set-Content -Path $starter -Encoding ASCII -Value @(
  "@echo off",
  "rem Starts Game Table (games-service scripts\windows\game-table.ps1). Options go to the script, e.g. -NoUpdate.",
  "powershell -NoProfile -ExecutionPolicy Bypass -File ""%~dp0game-table.ps1"" %*",
  # Its exit code passed on; a pause after a failure only for a person (as the package's game-table.cmd, D-362).
  'set "RC=%ERRORLEVEL%"',
  'set "HOLD=1"',
  'if "%RC%"=="0" set "HOLD="',
  'if defined CI set "HOLD="',
  'if defined GAME_TABLE_NO_PAUSE set "HOLD="',
  'if /i "%~1"=="download-games" set "HOLD="',
  'if /i "%~1"=="installed-games" set "HOLD="',
  "if defined HOLD pause",
  "exit /b %RC%"
)
if (-not $NoShortcut) {
  $lnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Game Table.lnk"
  if (-not (Test-Path $lnk)) {
    try {
      $shell = New-Object -ComObject WScript.Shell
      $s = $shell.CreateShortcut($lnk)
      $s.TargetPath = $starter
      $s.WorkingDirectory = $InstallDir
      $s.Description = "Game Table on this computer"
      $s.Save()
      Say "Desktop shortcut: Game Table"
    } catch { Note "No desktop shortcut ($($_.Exception.Message)); start with $starter." }
  }
}

# Which of two copies of a game is newer (D-502), number by number as packages/protocol/src/game-version.ts: above 0
# when $A is, below 0 when $B is, 0 when they are the same.
function Compare-GameVersion([string]$A, [string]$B) {
  $x = @($A -split "[.+-]" | ForEach-Object { if ($_ -match "^[0-9]+$") { [double]$_ } else { -1 } })
  $y = @($B -split "[.+-]" | ForEach-Object { if ($_ -match "^[0-9]+$") { [double]$_ } else { -1 } })
  for ($n = 0; $n -lt [Math]::Max($x.Count, $y.Count); $n++) {
    $p = 0
    $q = 0
    if ($n -lt $x.Count) { $p = $x[$n] }
    if ($n -lt $y.Count) { $q = $y[$n] }
    if ($p -ne $q) { return ($p - $q) }
  }
  return 0
}

# All games in one folder inside games-service: its own games reach the SDK by a relative path (../../packages).
$gamesDir = Join-Path $gs "table-games"
if (Test-Path $gamesDir) { Remove-Item -Recurse -Force $gamesDir }
New-Item -ItemType Directory -Force -Path $gamesDir | Out-Null
$from = @{}
$versions = @{}
$sources = @{} # .sources.json for the table host: the packages' games say "via": "package" (D-362)
$folders = @($have | ForEach-Object { [pscustomobject]@{ Repo = $_; Src = (Join-Path (Get-RepoFolder $_) "games"); Info = $null } })
$folders += @($keyPackages | ForEach-Object { [pscustomobject]@{ Repo = $_.Info.repository; Src = (Join-Path $_.Dir "games"); Info = $_.Info } })
foreach ($fo in $folders) {
  $r = $fo.Repo
  $src = $fo.Src
  if (-not (Test-Path $src)) { Note "$r has no games folder."; continue }
  $ids = @()
  foreach ($g in Get-ChildItem -Path $src -Directory) {
    if (-not (Test-Path (Join-Path $g.FullName "manifest.json"))) { continue }
    $dest = Join-Path $gamesDir $g.Name
    $version = ""
    try { $version = "$((Get-Content -Raw -Encoding UTF8 (Join-Path $g.FullName "manifest.json") | ConvertFrom-Json).version)" } catch { }
    # In two repositories, as while it moves from one to the other: the newer version is used, the older one left out (D-502).
    if ($from.ContainsKey($g.Name)) {
      $had = $from[$g.Name]
      $newer = (Compare-GameVersion $version $versions[$g.Name]) -gt 0
      $used = $had
      if ($newer) { $used = $r }
      Note "$($g.Name) is in $had ($($versions[$g.Name])) and in $r ($version); the one from $used is used."
      if (-not $newer) { continue }
      Remove-Item -Recurse -Force $dest
    }
    $versions[$g.Name] = $version
    Copy-Item -Recurse -Path $g.FullName -Destination $dest
    $from[$g.Name] = $r
    $ids += $g.Name
    if ($fo.Info) {
      $c = "$($fo.Info.commit)"
      if ($c.Length -gt 7) { $c = $c.Substring(0, 7) }
      $sources[$g.Name] = [ordered]@{ repo = $r; private = $true; branch = "$($fo.Info.branch)"; commit = $c; via = "package"; downloaded = (Get-Iso $fo.Info.downloaded) }
    } elseif ($sources.ContainsKey($g.Name)) { $sources.Remove($g.Name) }
  }
  Say "Games from ${r}: $($ids -join ', ')"
}
if ($sources.Count -gt 0) { [IO.File]::WriteAllText((Join-Path $gamesDir ".sources.json"), ($sources | ConvertTo-Json -Depth 4)) }

# --- Start -------------------------------------------------------------------------------------------------------
$keyFile = Join-Path $DataDir "table-key"
if (-not (Test-Path $keyFile)) {
  $bytes = New-Object byte[] 16
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  Set-Content -Path $keyFile -Value (($bytes | ForEach-Object { $_.ToString("x2") }) -join "") -Encoding ASCII
}

$busy = $null
try { $busy = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop } catch { }
if ($busy) { Fail "Port $Port is in use (another table still running?). Close it, or start with -Port 8081." }

# The address in the QR code: the one of the interface the default route uses, not a VPN's or a virtual switch's.
$ip = $null
$profileName = $null
try {
  $route = Get-NetRoute -DestinationPrefix "0.0.0.0/0" -ErrorAction Stop | Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1
  $ip = (Get-NetIPAddress -InterfaceIndex $route.ifIndex -AddressFamily IPv4 -ErrorAction Stop | Select-Object -First 1).IPAddress
  $profileName = (Get-NetConnectionProfile -InterfaceIndex $route.ifIndex -ErrorAction Stop).NetworkCategory
} catch { }

$env:PORT = "$Port"
$env:DATA_DIR = $DataDir
$env:GAMES_DIR = $gamesDir
$env:TABLE_KEY = (Get-Content $keyFile).Trim()
if (-not $env:TABLE_NAME) { $env:TABLE_NAME = $env:COMPUTERNAME }
$env:SHOW_TEST_GAMES = "0"
$env:SHOW_PREVIEW_GAMES = "0" # experiments are for scripts/local-table.sh only (D-426)
$env:LOCAL_TABLE = "1"
Remove-Item Env:CLOUD_URL -ErrorAction SilentlyContinue # no service: a table on its own
if ($ip) { $env:PUBLIC_URL = "http://${ip}:$Port" } else { Remove-Item Env:PUBLIC_URL -ErrorAction SilentlyContinue }

Say ""
Say "Game Table on this computer"
Say "  board:   http://localhost:$Port/board/"
if ($ip) { Say "  phones:  scan the QR code on the board (http://${ip}:$Port), on this computer's WiFi, not mobile data" }
Say "  service: none: players here only, no remote players"
Say "  data:    $DataDir"
Say "If Windows asks whether Node.js may communicate on networks, allow Private networks, or phones cannot join."
if ("$profileName" -eq "Public") {
  Note "This network is set to Public in Windows, which blocks phones. At home, set it to Private:"
  Note "Settings > Network & internet > (your WiFi) > Network profile type > Private."
}
Say "Stop with Ctrl+C or by closing this window."
Say ""

$hostArgs = @("apps/table-host/src/main.ts")
if ($SmokeTest) {
  $out = Join-Path $InstallDir "smoke-out.log"
  $err = Join-Path $InstallDir "smoke-err.log"
  $proc = Start-Process -FilePath $nodeExe -ArgumentList $hostArgs -WorkingDirectory $gs -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err
} else {
  $proc = Start-Process -FilePath $nodeExe -ArgumentList $hostArgs -WorkingDirectory $gs -PassThru -NoNewWindow
}

$up = $false
for ($i = 0; $i -lt 120 -and -not $proc.HasExited; $i++) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 2
    if ($r.StatusCode -eq 200) { $up = $true; break }
  } catch { }
  Start-Sleep -Milliseconds 500
}

if ($SmokeTest) {
  $problems = @()
  if (-not $up) { $problems += "the table did not answer on /health" }
  else {
    try {
      $b = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/board/" -TimeoutSec 5
      if ($b.StatusCode -ne 200) { $problems += "/board/ answered $($b.StatusCode)" }
    } catch { $problems += "/board/ failed: $($_.Exception.Message)" }
    $line = $null
    for ($i = 0; $i -lt 20 -and -not $line; $i++) {
      $line = Get-Content $out -ErrorAction SilentlyContinue | Where-Object { $_ -like "*table-host*games:*" } | Select-Object -First 1
      if (-not $line) { Start-Sleep -Milliseconds 500 }
    }
    if (-not $line) { $problems += "the host printed no games line" }
    else {
      $listed = ($line -replace "^.*?games:\s*", "" -replace "\s+\(.*$", "") -split ",\s*"
      foreach ($g in $ExpectGames) { if ($listed -notcontains $g) { $problems += "game $g is not on the table" } }
    }
  }
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
  Say "--- table host output ---"
  Get-Content $out, $err -ErrorAction SilentlyContinue | ForEach-Object { Say $_ }
  if ($problems.Count -gt 0) { Fail ("SMOKE TEST FAILED: " + ($problems -join "; ")) }
  Say "SMOKE TEST PASSED"
  exit 0
}

if (-not $up) {
  if ($proc.HasExited) { Fail "The table host stopped (exit $($proc.ExitCode)); see the messages above." }
  Note "The table host does not answer yet; open http://localhost:$Port/board/ yourself when it does."
} elseif (-not $NoOpen) {
  Start-Process "http://localhost:$Port/board/"
}
$proc.WaitForExit()
exit $proc.ExitCode
