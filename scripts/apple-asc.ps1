<#
.SYNOPSIS
  Provisions the iOS signing material MelodyHub needs through the App Store Connect API,
  so no Mac is required. Creates:
    - an Apple Development (IOS_DEVELOPMENT) certificate from a freshly generated RSA key
      (the key never touches the Windows certificate store; the .p12 is built in-process)
    - the App ID (bundle id), the device registration and an "iOS App Development" profile
  Exports the certificate as development.p12 and writes everything GitHub Actions needs into -OutDir.

.EXAMPLE
  pwsh -File scripts/apple-asc.ps1 -KeyP8 .build\apple\AuthKey_XXXX.p8 -KeyId XXXX -IssuerId <uuid> -OutDir .build\apple
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string]$KeyP8,
  [Parameter(Mandatory)] [string]$KeyId,
  [Parameter(Mandatory)] [string]$IssuerId,
  [Parameter(Mandatory)] [string]$OutDir,
  [string]$CertificateSubject = 'CN=liudubin, E=1293606314@qq.com, C=CN',
  [string]$BundleId = 'com.liudubin.melodyhub',
  [string]$BundleName = 'MelodyHub',
  [string]$DeviceUdid = '00008130-001E69EA3EE2001C',
  [string]$DeviceName = 'liudubin iPhone 15 Pro',
  [string]$ProfileName = 'MelodyHub Development',
  [switch]$ReuseExistingCertificate
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

function B64Url([byte[]]$bytes) { [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_') }

# --- ES256 JWT from the App Store Connect .p8 (PKCS#8 P-256) ---------------------------
# PowerShell cannot call the ReadOnlySpan overloads of ImportPkcs8PrivateKey, so the scalar (d)
# and point (Q) are pulled straight out of the DER and imported through ECParameters.
$pem = (Get-Content -Raw $KeyP8) -replace '-----(BEGIN|END) PRIVATE KEY-----', '' -replace '\s', ''
$der = [Convert]::FromBase64String($pem)
$dIndex = -1
for ($i = 0; $i + 36 -lt $der.Length; $i++) {
  if ($der[$i] -eq 0x02 -and $der[$i + 1] -eq 0x01 -and $der[$i + 2] -eq 0x01 -and $der[$i + 3] -eq 0x04 -and $der[$i + 4] -eq 0x20) { $dIndex = $i + 5; break }
}
$qIndex = -1
for ($i = 0; $i + 65 -lt $der.Length; $i++) {
  if ($der[$i] -eq 0x03 -and $der[$i + 1] -eq 0x42 -and $der[$i + 2] -eq 0x00 -and $der[$i + 3] -eq 0x04) { $qIndex = $i + 3; break }
}
if ($dIndex -lt 0 -or $qIndex -lt 0) { throw "could not locate the P-256 key material in $KeyP8" }
$ecParams = [System.Security.Cryptography.ECParameters]::new()
$ecParams.Curve = [System.Security.Cryptography.ECCurve+NamedCurves]::nistP256
$ecParams.D = [byte[]]$der[$dIndex..($dIndex + 31)]
$ecParams.Q = [System.Security.Cryptography.ECPoint]::new()
$ecParams.Q.X = [byte[]]$der[($qIndex + 1)..($qIndex + 32)]
$ecParams.Q.Y = [byte[]]$der[($qIndex + 33)..($qIndex + 64)]
$ecdsa = [System.Security.Cryptography.ECDsa]::Create()
$ecdsa.ImportParameters($ecParams)
if ($ecdsa.KeySize -ne 256) { throw "App Store Connect keys are P-256; this one reports key size $($ecdsa.KeySize)" }

function New-AscJwt {
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $header = @{ alg = 'ES256'; kid = $KeyId; typ = 'JWT' } | ConvertTo-Json -Compress
  $payload = @{ iss = $IssuerId; iat = $now; exp = $now + 1200; aud = 'appstoreconnect-v1' } | ConvertTo-Json -Compress
  $signingInput = "$(B64Url ([Text.Encoding]::UTF8.GetBytes($header))).$(B64Url ([Text.Encoding]::UTF8.GetBytes($payload)))"
  # The byte[] overload returns the raw r||s (IEEE P1363) form, which is exactly what JWS ES256 wants.
  $signature = $ecdsa.SignData([Text.Encoding]::ASCII.GetBytes($signingInput), [Security.Cryptography.HashAlgorithmName]::SHA256)
  return "$signingInput.$(B64Url $signature)"
}

function Invoke-Asc {
  param([string]$Method, [string]$Path, $Body)
  $params = @{ Method = $Method; Uri = "https://api.appstoreconnect.apple.com/v1$Path"; Headers = @{ Authorization = "Bearer $(New-AscJwt)" }; ContentType = 'application/json'; TimeoutSec = 60; SkipHttpErrorCheck = $true }
  if ($null -ne $Body) { $params.Body = ($Body | ConvertTo-Json -Depth 12 -Compress) }
  $resp = Invoke-WebRequest @params
  if ([int]$resp.StatusCode -ge 400) { throw "App Store Connect $Method $Path → HTTP $([int]$resp.StatusCode): $($resp.Content)" }
  if ([int]$resp.StatusCode -eq 204 -or [string]::IsNullOrWhiteSpace($resp.Content)) { return $null }
  return ($resp.Content | ConvertFrom-Json)
}

# --- 1. Certificate (fresh RSA key → PKCS#10 CSR → IOS_DEVELOPMENT) ---------------------
# The private key is persisted as PKCS#8 PEM next to the other artifacts so reruns reuse it.
$keyPemPath = Join-Path $OutDir 'MelodyHub-dev.key.pem'
$rsa = [System.Security.Cryptography.RSA]::Create(2048)
if (Test-Path $keyPemPath) {
  $keyPemText = Get-Content -Raw $keyPemPath
  $keyPemText = $keyPemText -replace '-----(BEGIN|END) PRIVATE KEY-----', ''
  $keyPemText = $keyPemText -replace '\s', ''
  # Minimal DER reader: returns @{Tag; Content(byte[])} for the TLV at the offset, advancing it.
  function Read-Tlv([byte[]]$b, [ref]$p) {
    $tag = $b[$p.Value]; $p.Value++
    $len = $b[$p.Value]; $p.Value++
    if ($len -band 0x80) { $n = $len -band 0x7f; $len = 0; for ($k = 0; $k -lt $n; $k++) { $len = ($len -shl 8) -bor $b[$p.Value]; $p.Value++ } }
    $content = if ($len -gt 0) { [byte[]]$b[$p.Value..($p.Value + $len - 1)] } else { [byte[]]@() }
    $p.Value += $len
    return @{ Tag = $tag; Content = $content }
  }
  function Read-Children([byte[]]$content) {
    $p = 0; $items = @()
    while ($p -lt $content.Length) { $items += ,(Read-Tlv $content ([ref]$p)) }
    return , $items
  }
  $outer = Read-Tlv ([Convert]::FromBase64String($keyPemText)) ([ref]0)
  $pkcs8 = Read-Children $outer.Content                       # INTEGER 0, SEQUENCE alg, OCTET STRING key
  $rsaKey = Read-Children (Read-Tlv $pkcs8[2].Content ([ref]0)).Content   # version, n, e, d, p, q, dp, dq, qinv
  function To-Int([byte[]]$v) { if ($v.Length -gt 1 -and $v[0] -eq 0) { return [byte[]]$v[1..($v.Length - 1)] } else { return $v } }
  if ($rsaKey.Count -lt 9) { throw "could not parse $keyPemPath (found $($rsaKey.Count) elements)" }
  $rp = [System.Security.Cryptography.RSAParameters]::new()
  $rp.Modulus = To-Int $rsaKey[1].Content; $rp.Exponent = To-Int $rsaKey[2].Content; $rp.D = To-Int $rsaKey[3].Content
  $rp.P = To-Int $rsaKey[4].Content; $rp.Q = To-Int $rsaKey[5].Content; $rp.DP = To-Int $rsaKey[6].Content
  $rp.DQ = To-Int $rsaKey[7].Content; $rp.InverseQ = To-Int $rsaKey[8].Content
  $rsa.ImportParameters($rp)
  Write-Host "[asc] reusing private key $keyPemPath"
} else {
  Set-Content -Path $keyPemPath -Value $rsa.ExportPkcs8PrivateKeyPem() -Encoding ascii
  Write-Host "[asc] generated private key → $keyPemPath"
}
$request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new($CertificateSubject, $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
$csrPem = $request.CreateSigningRequestPem()
Set-Content -Path (Join-Path $OutDir 'MelodyHub-Development.csr') -Value $csrPem -Encoding ascii

$myKeyBlob = $rsa.ExportParameters($false)
$reuse = $false
$cerPath = Join-Path $OutDir 'development.cer'
if (Test-Path $cerPath) {
  try {
    $cerBytes = [IO.File]::ReadAllBytes($cerPath)
    $existing = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($cerBytes)
    $existingKey = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($existing).ExportParameters($false)
    $reuse = ([Convert]::ToBase64String($existingKey.Modulus) -eq [Convert]::ToBase64String($myKeyBlob.Modulus))
  } catch { $reuse = $false }
}
if ($reuse) {
  $cert = [pscustomobject]@{ id = (Get-Content (Join-Path $OutDir 'cert-id.txt') -ErrorAction SilentlyContinue); attributes = [pscustomobject]@{ certificateContent = [Convert]::ToBase64String([IO.File]::ReadAllBytes($cerPath)); serialNumber = 'n/a'; expirationDate = 'n/a' } }
  Write-Host "[asc] reusing certificate $($cert.id) from $cerPath"
} else {
  $previousId = Get-Content (Join-Path $OutDir 'cert-id.txt') -ErrorAction SilentlyContinue
  if ($previousId) {
    Write-Host "[asc] revoking previous certificate $previousId (its key is no longer available)"
    try { Invoke-Asc DELETE "/certificates/$previousId" | Out-Null } catch { Write-Host "[asc]   (could not revoke: $_)" }
  }
  Write-Host '[asc] creating Apple Development certificate from the RSA key above'
  $cert = (Invoke-Asc POST '/certificates' @{
      data = @{ type = 'certificates'; attributes = @{ certificateType = 'IOS_DEVELOPMENT'; csrContent = $csrPem } }
    }).data
}
Set-Content -Path (Join-Path $OutDir 'cert-id.txt') -Value $cert.id
$cerBytes = [Convert]::FromBase64String($cert.attributes.certificateContent)
[IO.File]::WriteAllBytes($cerPath, $cerBytes)
Write-Host "[asc] certificate id=$($cert.id) serial=$($cert.attributes.serialNumber) expires=$($cert.attributes.expirationDate)"

$p12Password = [guid]::NewGuid().ToString('N')
$p12Path = Join-Path $OutDir 'development.p12'
$signed = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($cerBytes)
$withKey = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::CopyWithPrivateKey($signed, $rsa)
[IO.File]::WriteAllBytes($p12Path, $withKey.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $p12Password))
Set-Content -Path (Join-Path $OutDir 'p12-password.txt') -Value $p12Password -NoNewline
Write-Host "[asc] exported $p12Path (password stored in p12-password.txt)"

# --- 2. Bundle ID -----------------------------------------------------------------------
$bundle = (Invoke-Asc GET "/bundleIds?filter[identifier]=$BundleId&limit=1").data | Select-Object -First 1
if (-not $bundle) {
  $bundle = (Invoke-Asc POST '/bundleIds' @{
      data = @{ type = 'bundleIds'; attributes = @{ identifier = $BundleId; name = $BundleName; platform = 'IOS' } }
    }).data
  Write-Host "[asc] created bundle id $($bundle.id)"
} else { Write-Host "[asc] bundle id exists: $($bundle.id)" }

# --- 3. Device --------------------------------------------------------------------------
$device = (Invoke-Asc GET "/devices?filter[udid]=$DeviceUdid&limit=1").data | Select-Object -First 1
if (-not $device) {
  $device = (Invoke-Asc POST '/devices' @{
      data = @{ type = 'devices'; attributes = @{ name = $DeviceName; platform = 'IOS'; udid = $DeviceUdid } }
    }).data
  Write-Host "[asc] registered device $($device.id)"
} else { Write-Host "[asc] device exists: $($device.id) ($($device.attributes.name))" }

# --- 4. Profile (recreate so it always includes the new certificate and the device) -------
$existing = (Invoke-Asc GET "/profiles?filter[name]=$([uri]::EscapeDataString($ProfileName))&filter[profileType]=IOS_APP_DEVELOPMENT&limit=10").data
foreach ($old in $existing) {
  Write-Host "[asc] deleting old profile $($old.id)"
  Invoke-Asc DELETE "/profiles/$($old.id)" | Out-Null
}
$profile = (Invoke-Asc POST '/profiles' @{
    data = @{
      type = 'profiles'
      attributes = @{ name = $ProfileName; profileType = 'IOS_APP_DEVELOPMENT' }
      relationships = @{
        bundleId = @{ data = @{ type = 'bundleIds'; id = $bundle.id } }
        certificates = @{ data = @(@{ type = 'certificates'; id = $cert.id }) }
        devices = @{ data = @(@{ type = 'devices'; id = $device.id }) }
      }
    }
  }).data
$profilePath = Join-Path $OutDir 'MelodyHub_Development.mobileprovision'
$profileBytes = [Convert]::FromBase64String($profile.attributes.profileContent)
[IO.File]::WriteAllBytes($profilePath, $profileBytes)
$plistText = [Text.Encoding]::GetEncoding(28591).GetString($profileBytes)
$teamId = if ($plistText -match '<key>TeamIdentifier</key>\s*<array>\s*<string>([^<]+)</string>') { $Matches[1] } else { '' }
Write-Host "[asc] profile id=$($profile.id) → $profilePath (team $teamId)"

# --- 5. Values for GitHub secrets -------------------------------------------------------
$secrets = [ordered]@{
  APPLE_CERT_P12_BASE64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($p12Path))
  APPLE_CERT_PASSWORD = $p12Password
  APPLE_PROVISION_PROFILE_BASE64 = [Convert]::ToBase64String($profileBytes)
  APPLE_TEAM_ID = $teamId
}
$jsonPath = Join-Path $OutDir 'github-secrets.json'
$secrets | ConvertTo-Json | Set-Content -Path $jsonPath -Encoding UTF8
Write-Host "[asc] wrote $jsonPath (contains secrets — keep it out of git; .build/ is ignored)"
Write-Host "RESULT: OK team=$teamId cert=$($cert.id) profile=$($profile.id)"
