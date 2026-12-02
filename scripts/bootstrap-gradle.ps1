$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$toolsDirectory = Join-Path $taskRoot '.tools'
$downloadDirectory = Join-Path $toolsDirectory 'downloads'
$version = '9.9.1'
$archive = Join-Path $downloadDirectory "gradle-$version-bin.zip"
$destination = Join-Path $toolsDirectory "gradle-$version"
New-Item -ItemType Directory -Path $downloadDirectory -Force | Out-Null
$url = "https://services.gradle.org/distributions/gradle-$version-bin.zip"
$checksumContent = (Invoke-WebRequest -UseBasicParsing -Uri "$url.sha256").Content
$checksum = if ($checksumContent -is [byte[]]) { [Text.Encoding]::UTF8.GetString($checksumContent).Trim() } else { ([string]$checksumContent).Trim() }
if (!(Test-Path -LiteralPath $archive)) { Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive }
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $checksum) { throw 'Gradle checksum mismatch' }
if (!(Test-Path -LiteralPath $destination)) { Expand-Archive -LiteralPath $archive -DestinationPath $toolsDirectory }
@{ version = $version; url = $url; sha256 = $checksum } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $toolsDirectory 'gradle-source.json') -Encoding utf8
Write-Output "Gradle $version ready: $destination"
