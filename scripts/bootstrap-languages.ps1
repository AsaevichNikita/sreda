$ErrorActionPreference = 'Stop'
$toolsRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../.tools'))
New-Item -ItemType Directory -Path $toolsRoot -Force | Out-Null
function Install-Archive($Name, $Url, $Checksum = '') {
    $destination = Join-Path $toolsRoot $Name
    if (Test-Path -LiteralPath $destination) { return }
    $extension = if ($Url -match '\.(zip|vsix)$') { '.zip' } else { '.tar.gz' }
    $archive = Join-Path $toolsRoot ($Name + $extension)
    Write-Output "Downloading $Name"
    Invoke-WebRequest -Uri $Url -OutFile $archive
    if ($Checksum) { if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Checksum.ToLowerInvariant()) { throw "Checksum mismatch: $Name" } }
    $staging = Join-Path $toolsRoot ($Name + '-unpack')
    New-Item -ItemType Directory -Path $staging -Force | Out-Null
    if ($extension -eq '.zip') { Expand-Archive -LiteralPath $archive -DestinationPath $staging -Force } else { & tar -xf $archive -C $staging; if ($LASTEXITCODE -ne 0) { throw "Extraction failed: $Name" } }
    $children = @(Get-ChildItem -LiteralPath $staging)
    $source = if ($children.Count -eq 1 -and $children[0].PSIsContainer) { $children[0].FullName } else { $staging }
    $resolvedSource = (Resolve-Path -LiteralPath $source).Path
    if (!$resolvedSource.StartsWith($toolsRoot + [System.IO.Path]::DirectorySeparatorChar) -or !$destination.StartsWith($toolsRoot + [System.IO.Path]::DirectorySeparatorChar)) { throw 'Path outside .tools' }
    Move-Item -LiteralPath $resolvedSource -Destination $destination
    @{url=$Url;sha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $toolsRoot ($Name + '-source.json'))
    Write-Output "Ready: $Name"
}
$jdk = (Invoke-RestMethod -Uri 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows')[0].binary.package
Install-Archive 'jdk' $jdk.link $jdk.checksum
$jdtRuntime = (Invoke-RestMethod -Uri 'https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=x64&image_type=jdk&os=windows')[0].binary.package
Install-Archive 'jdk-ls' $jdtRuntime.link $jdtRuntime.checksum
$go = (Invoke-RestMethod -Uri 'https://go.dev/dl/?mode=json')[0].files | Where-Object { $_.os -eq 'windows' -and $_.arch -eq 'amd64' -and $_.kind -eq 'archive' } | Select-Object -First 1
Install-Archive 'go' ('https://go.dev/dl/' + $go.filename) $go.sha256
Install-Archive 'maven' 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip'
$jdtName = (Invoke-WebRequest -Uri 'https://download.eclipse.org/jdtls/snapshots/latest.txt').Content.Trim()
Install-Archive 'jdtls' ('https://download.eclipse.org/jdtls/snapshots/' + $jdtName)
foreach ($item in @(@{name='lua-ls';repo='LuaLS/lua-language-server';pattern='win32-x64.zip$'},@{name='stylua';repo='JohnnyMorganz/StyLua';pattern='stylua-windows-x86_64.zip$'},@{name='netcoredbg';repo='Samsung/netcoredbg';pattern='netcoredbg-win64.zip$'})) {
    $release = Invoke-RestMethod -Uri ('https://api.github.com/repos/' + $item.repo + '/releases/latest')
    $asset = $release.assets | Where-Object { $_.name -match $item.pattern } | Select-Object -First 1
    $checksum = if ($asset.digest -and $asset.digest.StartsWith('sha256:')) { $asset.digest.Substring(7) } else { '' }
    Install-Archive $item.name $asset.browser_download_url $checksum
}
$metadata = [xml](Invoke-WebRequest -Uri 'https://repo.maven.apache.org/maven2/com/microsoft/java/com.microsoft.java.debug.plugin/maven-metadata.xml').Content
$javaDebugVersion = $metadata.metadata.versioning.release
$javaDebug = Join-Path $toolsRoot 'jdtls/java-debug.jar'
if (!(Test-Path -LiteralPath $javaDebug)) { Invoke-WebRequest -Uri "https://repo.maven.apache.org/maven2/com/microsoft/java/com.microsoft.java.debug.plugin/$javaDebugVersion/com.microsoft.java.debug.plugin-$javaDebugVersion.jar" -OutFile $javaDebug }
$env:GOBIN = Join-Path $toolsRoot 'go-tools'
$env:GOPATH = Join-Path $toolsRoot 'gopath'
$env:GOCACHE = Join-Path $toolsRoot 'go-cache'
$goExe = Join-Path $toolsRoot 'go/bin/go.exe'
if (!(Test-Path -LiteralPath (Join-Path $env:GOBIN 'gopls.exe'))) { & $goExe install golang.org/x/tools/gopls@latest; if ($LASTEXITCODE -ne 0) { throw 'gopls install failed' } }
if (!(Test-Path -LiteralPath (Join-Path $env:GOBIN 'dlv.exe'))) { & $goExe install github.com/go-delve/delve/cmd/dlv@latest; if ($LASTEXITCODE -ne 0) { throw 'Delve install failed' } }
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'
if (!(Test-Path -LiteralPath (Join-Path $toolsRoot 'dotnet-tools/csharp-ls.exe'))) { & dotnet tool install csharp-ls --version 0.24.0 --tool-path (Join-Path $toolsRoot 'dotnet-tools'); if ($LASTEXITCODE -ne 0) { throw 'csharp-ls install failed' } }
Install-Archive 'lua-source' 'https://www.lua.org/ftp/lua-5.4.8.tar.gz'
$luaDir = Join-Path $toolsRoot 'lua'
New-Item -ItemType Directory -Path $luaDir -Force | Out-Null
$luaExe = Join-Path $luaDir 'lua.exe'
if (!(Test-Path -LiteralPath $luaExe)) {
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $toolsRoot 'lua-source/src') -Filter '*.c' | Where-Object { $_.Name -ne 'luac.c' } | Select-Object -ExpandProperty FullName)
    & (Join-Path $toolsRoot 'llvm/bin/clang.exe') -O2 -DLUA_USE_WINDOWS $sources -o $luaExe
    if ($LASTEXITCODE -ne 0) { throw 'Lua build failed' }
}
$luaDebug = Invoke-RestMethod -Uri 'https://open-vsx.org/api/actboy168/lua-debug/win32-x64/latest'
Install-Archive 'lua-debug' $luaDebug.files.download
$pythonTools = Join-Path $toolsRoot 'python-tools/Scripts/python.exe'
if (!(Test-Path -LiteralPath $pythonTools)) {
    $pythonRoot = Join-Path $env:LOCALAPPDATA 'Programs/Python'
    $python = Get-ChildItem -LiteralPath $pythonRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'python.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (!$python) { $python = (Get-Command python -ErrorAction SilentlyContinue).Source }
    if (!$python -or $python -match 'WindowsApps') { throw 'Install Python 3.10+ before preparing the Python tools.' }
    & $python -m venv (Join-Path $toolsRoot 'python-tools')
    if ($LASTEXITCODE -ne 0) { throw 'Python tool environment creation failed' }
}
& $pythonTools -m pip install --disable-pip-version-check 'debugpy==1.8.22' 'ruff==0.17.6'
if ($LASTEXITCODE -ne 0) { throw 'Python tool installation failed' }
Write-Output 'Language tools ready.'
