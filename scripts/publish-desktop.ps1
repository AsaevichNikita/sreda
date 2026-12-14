param(
    [Parameter(Mandatory)][string]$Unpacked,
    [Parameter(Mandatory)][string]$Installer,
    [switch]$Enable
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$source = (Resolve-Path -LiteralPath $Unpacked).Path
$setup = (Get-Item -LiteralPath $Installer).FullName
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$root = Join-Path $desktop 'Sreda'
$builds = Join-Path $root 'Builds'
$asar = Join-Path $source 'resources/app.asar'
$version = (Get-Content -Raw -LiteralPath (Join-Path $repo 'package.json') | ConvertFrom-Json).version
Push-Location $repo
try {
    & node -e "const a=require('@electron/asar'),p=JSON.parse(a.extractFile(process.argv[1],'package.json'));if(p.name!=='sreda-ide'||p.version!==process.argv[2])process.exit(1)" $asar $version
    if ($LASTEXITCODE -ne 0) { throw 'Packaged version does not match the repository.' }
} finally { Pop-Location }
if (!(Test-Path -LiteralPath (Join-Path $source 'Sreda.exe') -PathType Leaf)) { throw 'Sreda.exe is missing.' }
$hash = (Get-FileHash -LiteralPath $setup).Hash
$destination = Join-Path $builds ("$version-" + $hash.Substring(0,12).ToLowerInvariant())
$exe = Join-Path $destination 'Sreda.exe'

function Publish-File([string]$Temporary, [string]$Target) {
    if ([IO.File]::Exists($Target)) {
        # PowerShell can coerce a null backup path to an empty string.
        [IO.File]::Replace($Temporary, $Target, [System.Management.Automation.Language.NullString]::Value)
    } else { [IO.File]::Move($Temporary, $Target) }
}

function Get-UnpackedPaths([string]$Archive, [string]$ExpectedVersion) {
    # Unpacked dependencies can change between versions. Use that build's own manifest.
    $read = @'
const asar = require('@electron/asar');
const path = require('node:path');
const [file, version] = process.argv.slice(1);
const pkg = JSON.parse(asar.extractFile(file, 'package.json'));
if (pkg.name !== 'sreda-ide' || pkg.version !== version) process.exit(1);
const paths = new Set();
for (const item of asar.listPackage(file, { isPack: true })) {
    const prefix = 'unpack : ' + path.sep;
    if (!item.startsWith(prefix)) continue;
    let relative = item.slice(prefix.length);
    while (relative !== '.' && !paths.has(relative)) {
        paths.add(relative);
        relative = path.dirname(relative);
    }
}
console.log(JSON.stringify([...paths]));
'@
    $data = & node -e $read $Archive $ExpectedVersion
    if ($LASTEXITCODE -ne 0) { throw "Unrecognized Sreda package: $Archive" }
    $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in ($data | ConvertFrom-Json)) { [void]$paths.Add($entry) }
    return ,$paths
}

function Remove-OldBuild([IO.DirectoryInfo]$Candidate, [string]$OldVersion, [bool]$DesktopBuild) {
    $folder = $Candidate.FullName
    $prefix = $folder + '\'
    if ($source.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
        $setup.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
        $source -eq $folder -or $destination -eq $folder) { return }
    $program = if ($DesktopBuild) { $folder } else { Join-Path $folder 'win-unpacked' }
    $extra = @('.icon-ico', '.icon-ico\icon.ico', 'builder-debug.yml', 'builder-effective-config.yaml',
        'latest.yml', "Sreda Setup $OldVersion.exe", "Sreda Setup $OldVersion.exe.blockmap")

    # Check every entry before opening the archive or deleting anything. Never descend into links.
    $directories = [Collections.Generic.List[IO.DirectoryInfo]]::new()
    $files = [Collections.Generic.List[string]]::new()
    $dependencies = [Collections.Generic.List[string]]::new()
    $directories.Add($Candidate)
    for ($i = 0; $i -lt $directories.Count; $i++) {
        foreach ($entry in $directories[$i].EnumerateFileSystemInfos()) {
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
            $isDirectory = $entry -is [IO.DirectoryInfo]
            if (!$isDirectory -and ($entry.Attributes -band [IO.FileAttributes]::ReadOnly)) { return }
            if ($isDirectory) { $directories.Add($entry) } else { $files.Add($entry.FullName) }
            if ($entry.FullName -eq $program -and $isDirectory) { continue }
            if (!$entry.FullName.StartsWith($program + '\', [StringComparison]::OrdinalIgnoreCase)) {
                $relative = $entry.FullName.Substring($prefix.Length)
                if ($relative -notin $extra -or $isDirectory -ne ($relative -eq '.icon-ico')) { return }
                continue
            }
            $relative = $entry.FullName.Substring($program.Length + 1)
            # electron-builder omits the update manifest on --dir / --prepackaged builds.
            if (!$isDirectory -and $relative -eq 'resources\app-update.yml') {
                if ($entry.Length -gt 4096 -or
                    [IO.File]::ReadAllText($entry.FullName) -notmatch '(?m)^updaterCacheDirName: sreda-ide-updater\r?$') { return }
                continue
            }
            $unpackedPrefix = 'resources\app.asar.unpacked\'
            if ($relative.StartsWith($unpackedPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                $dependencies.Add($relative.Substring($unpackedPrefix.Length))
                continue
            }
            $reference = [IO.Path]::Combine($source, $relative)
            if ($isDirectory) {
                if (![IO.Directory]::Exists($reference)) { return }
            } elseif (![IO.File]::Exists($reference)) { return }
        }
    }
    $oldExe = Join-Path $program 'Sreda.exe'
    $oldArchive = Join-Path $program 'resources\app.asar'
    if (![IO.File]::Exists($oldExe) -or ![IO.File]::Exists($oldArchive)) { return }
    $manifest = Get-UnpackedPaths $oldArchive $OldVersion
    foreach ($dependency in $dependencies) {
        if (!$manifest.Contains($dependency)) { return }
    }
    foreach ($process in Get-Process -Name 'Sreda','llama-server' -ErrorAction SilentlyContinue) {
        if (!$process.Path -or $process.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { return }
    }
    # A locked installer or resource must leave the entire build available for a later retry.
    foreach ($file in $files) {
        [IO.File]::Open($file, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::None).Dispose()
    }
    # Delete the executable first. An active Windows image blocks deletion before its files change.
    [IO.File]::Delete($oldExe)
    foreach ($file in $files) {
        if ($file -ne $oldExe) { [IO.File]::Delete($file) }
    }
    # Non-recursive removal leaves files that appeared after inspection alone.
    for ($i = $directories.Count - 1; $i -ge 0; $i--) {
        [IO.Directory]::Delete($directories[$i].FullName)
    }
    Write-Output "Removed previous local Sreda build: $folder"
}

function Remove-SupersededBuilds([string]$Parent, [bool]$DesktopBuild) {
    $base = Get-Item -LiteralPath $Parent -Force
    for ($ancestor = $base; $ancestor; $ancestor = $ancestor.Parent) {
        if ($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
    }
    $pattern = if ($DesktopBuild) { '^(\d+\.\d+\.\d+)-[0-9a-f]{12}$' } else { '^release-(\d+\.\d+\.\d+)$' }
    foreach ($candidate in $base.EnumerateDirectories()) {
        if ($candidate.Name -notmatch $pattern -or $candidate.Parent.FullName -ne $base.FullName -or
            ($candidate.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
        $oldVersion = $Matches[1]
        try {
            if ([version]$oldVersion -gt [version]$version) { continue }
            if (!$DesktopBuild -and [version]$oldVersion -eq [version]$version) { continue }
            Remove-OldBuild $candidate $oldVersion $DesktopBuild
        } catch { Write-Warning "Skipped cleanup of $($candidate.FullName): $_" }
    }
}

$mutex = New-Object Threading.Mutex($false, 'Local\SredaDesktopPublish')
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another desktop publication is in progress.' }
    [void][IO.Directory]::CreateDirectory($builds)
    $shell = New-Object -ComObject WScript.Shell
    $shortcuts = @((Join-Path $root 'Sreda.lnk'), (Join-Path $desktop 'Sreda.lnk'))
    foreach ($shortcut in $shortcuts) {
        if ([IO.File]::Exists($shortcut) -and [IO.Path]::GetFileName($shell.CreateShortcut($shortcut).TargetPath) -ne 'Sreda.exe') {
            throw "Existing shortcut belongs to another program: $shortcut"
        }
    }
    if (![IO.Directory]::Exists($destination)) {
        $staging = Join-Path $builds ('.publishing-' + [guid]::NewGuid())
        Copy-Item -LiteralPath $source -Destination $staging -Recurse
        if ((Get-FileHash -LiteralPath (Join-Path $staging 'resources/app.asar')).Hash -ne (Get-FileHash -LiteralPath $asar).Hash) {
            throw 'Desktop copy failed verification.'
        }
        [IO.Directory]::Move($staging, $destination)
    }
    if (![IO.File]::Exists($exe)) { throw "Incomplete desktop build: $destination" }
    $toolSource = Join-Path $repo '.tools'
    $toolLink = Join-Path $root '.tools'
    if ([IO.Directory]::Exists($toolSource) -and !(Test-Path -LiteralPath $toolLink)) {
        [void](New-Item -ItemType Junction -Path $toolLink -Target $toolSource)
    }
    $publishedSetup = Join-Path $root 'Sreda-Setup.exe'
    if (!([IO.File]::Exists($publishedSetup)) -or (Get-FileHash -LiteralPath $publishedSetup).Hash -ne $hash) {
        $temporary = Join-Path $root ('.installer-' + [guid]::NewGuid() + '.tmp')
        [IO.File]::Copy($setup, $temporary)
        if ((Get-FileHash -LiteralPath $temporary).Hash -ne $hash) { throw 'Installer copy failed verification.' }
        Publish-File $temporary $publishedSetup
    }
    foreach ($shortcut in $shortcuts) {
        $temporary = Join-Path (Split-Path -Parent $shortcut) ('.sreda-' + [guid]::NewGuid() + '.lnk')
        $link = $shell.CreateShortcut($temporary)
        $link.TargetPath = $exe
        $link.WorkingDirectory = $destination
        $link.IconLocation = "$exe,0"
        $link.Description = "Sreda $version"
        $link.Save()
        Publish-File $temporary $shortcut
    }
    if ($Enable) {
        [void][IO.Directory]::CreateDirectory((Join-Path $repo '.sreda'))
        [IO.File]::WriteAllText((Join-Path $repo '.sreda/publish-desktop.enabled'), '')
    }
    Write-Output "Published Sreda $version to $root"
    try {
        if ((Get-Item -LiteralPath $destination -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'The current build is a link.'
        }
        Push-Location -LiteralPath $repo
        try {
            Remove-SupersededBuilds $repo $false
            Remove-SupersededBuilds $builds $true
        } finally { Pop-Location }
    } catch { Write-Warning "Skipping local build cleanup: $_" }
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
