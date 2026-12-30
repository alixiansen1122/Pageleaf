# Requires PowerShell 7.4 or later and the release maintainer's Windows key.
[CmdletBinding()]
param(
    [string]$Output = (Join-Path $PSScriptRoot '../outputs/Pageleaf-2.3'),
    [string]$KeyName = 'Pageleaf.Release.Signing.1'
)
$ErrorActionPreference='Stop'
$Output=(Resolve-Path -LiteralPath $Output).Path
$version=([xml](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Pageleaf.csproj') -Raw)).Project.PropertyGroup.Version
$manifest=[ordered]@{version=$version;files=[ordered]@{}}
foreach($file in @("Pageleaf-$version-win-x64-Setup.exe","Pageleaf-$version-win-x64.zip","Pageleaf-$version-source.zip")){
    $manifest.files[$file]=(Get-FileHash -LiteralPath (Join-Path $Output $file) -Algorithm SHA256).Hash
}
$inputBytes=[Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $manifest -Depth 4))
$public=[Security.Cryptography.ECDsa]::Create()
$key=[Security.Cryptography.CngKey]::Open($KeyName)
$signer=[Security.Cryptography.ECDsaCng]::new($key)
try {
    $public.ImportFromPem((Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Assets/ReleasePublic.pem') -Raw))
    $alg=[Security.Cryptography.HashAlgorithmName]::SHA256
    $sig=$signer.SignData($inputBytes,$alg)
    if(!$public.VerifyData($inputBytes,$sig,$alg)){throw "Wrong key for this release"}
    [IO.File]::WriteAllBytes((Join-Path $Output 'manifest.json'),$inputBytes)
    [IO.File]::WriteAllBytes((Join-Path $Output 'manifest.sig'),$sig)
    $manifest.files.GetEnumerator() | ForEach-Object { $_.Value+'  '+$_.Key } | Set-Content -LiteralPath (Join-Path $Output 'SHA256SUMS.txt') -Encoding ascii
    Write-Output "Signed and verified Pageleaf $version"
} finally { $signer.Dispose(); $key.Dispose(); $public.Dispose() }
