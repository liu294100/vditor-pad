param(
    [string]$Version = ""
)

$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if ([string]::IsNullOrWhiteSpace($Version)) {
    # Read as UTF-8 explicitly (Windows PowerShell 5.1 defaults to the ANSI code page)
    $PackageJson = [IO.File]::ReadAllText((Join-Path $Root "package.json"), [Text.Encoding]::UTF8)
    $VersionMatch = [regex]::Match($PackageJson, '"version"\s*:\s*"([^"]+)"')
    if (-not $VersionMatch.Success) { throw "Unable to read version from package.json" }
    $Version = $VersionMatch.Groups[1].Value
}
if ($Version -notmatch '^[0-9A-Za-z][0-9A-Za-z._-]*$') {
    throw "Invalid release version: $Version"
}

$Dist = Join-Path $Root "dist"
$Release = Join-Path $Root "release"
$OneFile = Join-Path $Release "VditorPad-Windows-x64-onefile-v$Version"
$Portable = Join-Path $Dist "VditorPad-Windows-x64-portable-v$Version.exe"
$Setup = Join-Path $Dist "VditorPad-Windows-x64-setup-v$Version.exe"

function Invoke-WithRetry {
    param(
        [Parameter(Mandatory = $true)][string]$Description,
        [Parameter(Mandatory = $true)][scriptblock]$Action,
        [int]$Attempts = 6
    )
    for ($Attempt = 1; $Attempt -le $Attempts; $Attempt++) {
        try {
            & $Action
            return
        }
        catch {
            if ($Attempt -eq $Attempts) {
                throw "$Description failed after $Attempts attempts: $($_.Exception.Message)"
            }
            Write-Warning "$Description failed (attempt $Attempt/$Attempts); retrying in 2 seconds."
            Start-Sleep -Seconds 2
        }
    }
}

foreach ($Required in @($Portable, $Setup)) {
    if (-not (Test-Path -LiteralPath $Required)) { throw "Expected build output not found: $Required" }
}

New-Item -ItemType Directory -Force $Release | Out-Null
if (Test-Path -LiteralPath $OneFile) {
    Invoke-WithRetry "Remove $OneFile" { Remove-Item -LiteralPath $OneFile -Recurse -Force -ErrorAction Stop }
}
New-Item -ItemType Directory -Force $OneFile | Out-Null

# 1) Onefile (no install): portable exe + launchers + docs
Invoke-WithRetry "Copy portable executable" {
    Copy-Item $Portable (Join-Path $OneFile "VditorPad.exe") -Force -ErrorAction Stop
}
$Launchers = @{
    "Run.cmd"         = "@echo off`r`nstart `"`" `"%~dp0VditorPad.exe`" %*`r`n"
    "Run-Hidden.cmd"  = "@echo off`r`nstart `"`" `"%~dp0VditorPad.exe`" --hidden`r`n"
}
foreach ($Item in $Launchers.GetEnumerator()) {
    Set-Content -LiteralPath (Join-Path $OneFile $Item.Key) -Value $Item.Value -Encoding ASCII -NoNewline
}

$Guide = @"
VditorPad v$Version

1. VditorPad.exe / Run.cmd: start the editor (drag .md files or folders onto it).
2. Run-Hidden.cmd: start silently in the system tray.
3. Tray icon: show window, new document, open file, recent files, close-to-tray, start at login.
4. Shortcuts: Ctrl+/ source mode, Ctrl+Shift+P command palette, Ctrl+P quick open, F8 focus, F9 typewriter.
5. Images pasted or dropped are saved next to the document (./assets by default).
6. For file association (.md double-click) and Start-menu entry, use the setup installer instead.

Config: %APPDATA%\VditorPad\settings.json
See README.md for English documentation or README_zh.md for Chinese documentation.
"@
Set-Content -LiteralPath (Join-Path $OneFile "Quick-Start.txt") -Value $Guide -Encoding ASCII
Copy-Item (Join-Path $Root "README.md") $OneFile
Copy-Item (Join-Path $Root "README_zh.md") $OneFile
Copy-Item (Join-Path $Root "assets\icon.png") (Join-Path $OneFile "vditorpad.png")

$OneFileZip = "$OneFile.zip"
if (Test-Path -LiteralPath $OneFileZip) {
    Invoke-WithRetry "Remove $OneFileZip" { Remove-Item -LiteralPath $OneFileZip -Force -ErrorAction Stop }
}
Invoke-WithRetry "Create onefile ZIP" {
    Compress-Archive -Path (Join-Path $OneFile "*") -DestinationPath $OneFileZip -CompressionLevel Optimal -ErrorAction Stop
}
Write-Output "Created: $OneFileZip"

# 2) Installer: NSIS setup (.md association, Start menu, desktop shortcut)
$SetupOut = Join-Path $Release (Split-Path $Setup -Leaf)
Invoke-WithRetry "Copy setup installer" { Copy-Item $Setup $SetupOut -Force -ErrorAction Stop }
Write-Output "Created: $SetupOut"
