$ErrorActionPreference = 'Stop'
$toolsRoot = Join-Path $PSScriptRoot '../.tools'
New-Item -ItemType Directory -Path $toolsRoot -Force | Out-Null
$toolsRoot = (Resolve-Path -LiteralPath $toolsRoot).Path
$packages = @(
    @{ Repo = 'mstorsjo/llvm-mingw'; Pattern = 'ucrt-x86_64.zip$'; Folder = 'llvm' },
    @{ Repo = 'Kitware/CMake'; Pattern = 'windows-x86_64.zip$'; Folder = 'cmake' },
    @{ Repo = 'ninja-build/ninja'; Pattern = '^ninja-win.zip$'; Folder = 'ninja' }
)
foreach ($package in $packages) {
    $destination = Join-Path $toolsRoot $package.Folder
    if (Test-Path -LiteralPath $destination) { continue }
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$($package.Repo)/releases/latest"
    $asset = $release.assets | Where-Object { $_.name -match $package.Pattern } | Select-Object -First 1
    if (!$asset) { throw "No matching asset for $($package.Repo)" }
    $archive = Join-Path $toolsRoot $asset.name
    Write-Output "Downloading $($asset.name)"
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $archive
    if ($asset.digest -and $asset.digest.StartsWith('sha256:')) {
        $actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $asset.digest.Substring(7)) { throw "Checksum mismatch: $($asset.name)" }
    }
    $staging = Join-Path $toolsRoot ($package.Folder + '-unpack')
    Expand-Archive -LiteralPath $archive -DestinationPath $staging -Force
    $children = @(Get-ChildItem -LiteralPath $staging)
    $source = if ($children.Count -eq 1 -and $children[0].PSIsContainer) { $children[0].FullName } else { $staging }
    $resolvedSource = (Resolve-Path -LiteralPath $source).Path
    $resolvedDestination = [System.IO.Path]::GetFullPath($destination)
    if (!$resolvedSource.StartsWith($toolsRoot + [System.IO.Path]::DirectorySeparatorChar) -or !$resolvedDestination.StartsWith($toolsRoot + [System.IO.Path]::DirectorySeparatorChar)) { throw 'Target is outside project tools directory' }
    Move-Item -LiteralPath $resolvedSource -Destination $resolvedDestination
    $asset | Select-Object name,browser_download_url,digest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $toolsRoot ($package.Folder + '-source.json')) -Encoding UTF8
    Write-Output "Ready: $destination"
}
