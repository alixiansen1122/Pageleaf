[CmdletBinding()]
param(
    [string]$DotNet = "dotnet.exe",
    [string]$Iscc = "ISCC.exe",
    [string]$WebViewInstaller = (Join-Path $PSScriptRoot '../tmp/pageleaf-next/WebView2-x64.exe'),
    [string]$Output = (Join-Path $PSScriptRoot '../outputs/Pageleaf-2.4'),
    [switch]$Offline,
    [switch]$SkipPublish
)
$ErrorActionPreference='Stop'
$Output=[IO.Path]::GetFullPath($Output)
$payload=Join-Path $Output 'Pageleaf'
$project=Join-Path $PSScriptRoot 'Pageleaf.csproj'
if((Test-Path (Join-Path $payload 'PageleafData')) -or (Test-Path (Join-Path $payload 'portable.flag'))){
    throw 'Build to an empty output directory. Portable user data must never be packaged.'
}
if(!$SkipPublish){
    if(!$Offline){
        & $DotNet restore $project --locked-mode -r win-x64
        if ($LASTEXITCODE -ne 0) { throw 'NuGet restore failed' }
    }
    & $DotNet publish $project --no-restore -c Release -r win-x64 --self-contained true -o $payload -p:DebugType=None -p:DebugSymbols=false
    if ($LASTEXITCODE -ne 0) {throw 'Publish failed'}
}
if(!(Test-Path (Join-Path $payload 'Pageleaf.exe'))){throw 'Pageleaf.exe missing'}
$WebViewInstaller=(Resolve-Path -LiteralPath $WebViewInstaller).Path
$cert=Get-AuthenticodeSignature -LiteralPath $WebViewInstaller
if ($cert.Status -ne 'Valid' -or $cert.SignerCertificate.Subject -notlike '*Microsoft Corporation*') {
    throw 'WebView2 installer must be signed by Microsoft.'
}
& $Iscc /Qp "/DPayload=$payload" "/DDestination=$Output" "/DRuntimeFile=$WebViewInstaller" (Join-Path $PSScriptRoot 'Pageleaf.iss')
if($LASTEXITCODE -ne 0){throw 'Setup compilation failed'}
$zip=Join-Path $Output 'Pageleaf-2.4.0-win-x64.zip'
$stream=[IO.File]::Open($zip,[IO.FileMode]::Create)
try {
    $archive=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach($file in Get-ChildItem -LiteralPath $payload -Recurse -File){
            $name='Pageleaf/'+[IO.Path]::GetRelativePath($payload,$file.FullName).Replace('\','/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$name)
        }
        [void]$archive.CreateEntry('Pageleaf/portable.flag')
    } finally { $archive.Dispose() }
} finally { $stream.Dispose() }
Get-FileHash -LiteralPath $zip,(Join-Path $Output 'Pageleaf-2.4.0-win-x64-Setup.exe') -Algorithm SHA256 |
    ForEach-Object { $_.Hash + '  ' + [IO.Path]::GetFileName($_.Path) } |
    Set-Content -LiteralPath (Join-Path $Output 'SHA256SUMS.txt') -Encoding ascii
