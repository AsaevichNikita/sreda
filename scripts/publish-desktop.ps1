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
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
