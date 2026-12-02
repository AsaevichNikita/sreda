$ErrorActionPreference = 'Stop'
$toolsRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../.tools'))
$helmDirectory = Join-Path $toolsRoot 'helm-ls'
New-Item -ItemType Directory -Path $helmDirectory -Force | Out-Null
$version = 'v0.5.4'
$url = "https://github.com/mrjosh/helm-ls/releases/download/$version/helm_ls_windows_amd64.exe"
$target = Join-Path $helmDirectory 'helm_ls.exe'
if (!(Test-Path -LiteralPath $target)) { Invoke-WebRequest -Uri $url -OutFile $target }
$checksumContent = (Invoke-WebRequest -Uri "https://github.com/mrjosh/helm-ls/releases/download/$version/helm_ls_windows_amd64.sha256sum").Content
if ($checksumContent -is [byte[]]) { $checksumContent = [Text.Encoding]::UTF8.GetString($checksumContent) }
$checksum = ($checksumContent.Trim() -split '\s+')[0]
if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $checksum) { throw 'Helm LS checksum mismatch' }
@{url=$url;sha256=$checksum;version=$version} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $toolsRoot 'helm-ls-source.json')
Write-Output "Helm Language Server $version ready."
$cliVersion = 'v4.3.2'
$cliUrl = "https://get.helm.sh/helm-$cliVersion-windows-amd64.zip"
$cliArchive = Join-Path $toolsRoot "helm-$cliVersion-windows-amd64.zip"
$cliSha = '77c5c782aaef1abbfafe75b88412d2b6df8e4a36d14522273397f0d02c6ecc29'
if (!(Test-Path -LiteralPath $cliArchive) -or (Get-FileHash -LiteralPath $cliArchive).Hash -ne $cliSha) {
  Invoke-WebRequest -Uri $cliUrl -OutFile $cliArchive
}
if ((Get-FileHash -LiteralPath $cliArchive).Hash -ne $cliSha) {throw 'Helm CLI archive checksum mismatch'}
$cliUnpacked = Join-Path $toolsRoot "helm-$cliVersion"
Expand-Archive -LiteralPath $cliArchive -DestinationPath $cliUnpacked -Force
$cliDir = Join-Path $toolsRoot 'helm'
New-Item -ItemType Directory -Force -Path $cliDir | Out-Null
foreach ($item in 'helm.exe','LICENSE') {Copy-Item -LiteralPath (Join-Path $cliUnpacked "windows-amd64/$item") -Destination $cliDir -Force}
Write-Output "Helm CLI $cliVersion ready."
$actionlintVersion = '1.7.12'
$actionlintArchive = Join-Path $toolsRoot "actionlint-$actionlintVersion.zip"
$actionlintSha = '6e7241b51e6817ea6a047693d8e6fed13b31819c9a0dd6c5a726e1592d22f6e9'
if (!(Test-Path -LiteralPath $actionlintArchive) -or (Get-FileHash -LiteralPath $actionlintArchive).Hash -ne $actionlintSha) {
  $asset = "actionlint_${actionlintVersion}_windows_amd64.zip"
  Invoke-WebRequest "https://github.com/rhysd/actionlint/releases/download/v$actionlintVersion/$asset" -OutFile $actionlintArchive
}
if ((Get-FileHash -LiteralPath $actionlintArchive).Hash -ne $actionlintSha) {throw 'actionlint archive checksum mismatch'}
Expand-Archive -LiteralPath $actionlintArchive -DestinationPath (Join-Path $toolsRoot 'actionlint') -Force
Write-Output "actionlint $actionlintVersion ready."
$promVersion = '3.10.0'
$promAsset = "prometheus-$promVersion.windows-amd64.zip"
$promArchive = Join-Path $toolsRoot $promAsset
$promSha = '9c20b5d827d66480d077327c4d3f6c56cd1e3bcfc62abe04f257d8ba339d0bf6'
if (!(Test-Path -LiteralPath $promArchive) -or (Get-FileHash -LiteralPath $promArchive).Hash -ne $promSha) {
  Invoke-WebRequest "https://github.com/prometheus/prometheus/releases/download/v$promVersion/$promAsset" -OutFile $promArchive
}
if ((Get-FileHash -LiteralPath $promArchive).Hash -ne $promSha) {throw 'Prometheus archive checksum mismatch'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$promZip = [IO.Compression.ZipFile]::OpenRead($promArchive)
try {
  $promDir = New-Item -ItemType Directory -Force (Join-Path $toolsRoot 'prometheus')
  foreach ($name in 'promtool.exe','LICENSE','NOTICE') {
    $entry = $promZip.GetEntry("prometheus-$promVersion.windows-amd64/$name")
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $promDir.FullName $name),$true)
  }
} finally { $promZip.Dispose() }
$shellDirectory = Join-Path $toolsRoot 'shell-tools'
New-Item -ItemType Directory -Path $shellDirectory -Force | Out-Null
$shfmtUrl = 'https://github.com/mvdan/sh/releases/download/v3.14.1/shfmt_v3.14.1_windows_amd64.exe'
$shfmtFile = Join-Path $shellDirectory 'shfmt.exe'
if (!(Test-Path -LiteralPath $shfmtFile)) { Invoke-WebRequest $shfmtUrl -OutFile $shfmtFile }
$shellcheckUrl = 'https://github.com/koalaman/shellcheck/releases/download/v0.11.0/shellcheck-v0.11.0.zip'
$shellcheckArchive = Join-Path $shellDirectory 'shellcheck.zip'
if (!(Test-Path -LiteralPath (Join-Path $shellDirectory 'shellcheck.exe'))) {
  Invoke-WebRequest $shellcheckUrl -OutFile $shellcheckArchive
  Expand-Archive -LiteralPath $shellcheckArchive -DestinationPath $shellDirectory -Force
}
@{shfmt=@{url=$shfmtUrl;sha256=(Get-FileHash -LiteralPath $shfmtFile -Algorithm SHA256).Hash};shellcheck=@{url=$shellcheckUrl;sha256=(Get-FileHash -LiteralPath $shellcheckArchive -Algorithm SHA256).Hash}} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $toolsRoot 'shell-tools-source.json')
Write-Output 'Bash formatting and lint tools ready.'
