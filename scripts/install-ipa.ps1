<#
.SYNOPSIS
  Installs a MelodyHub IPA on a connected iPhone over USB (Windows).

.DESCRIPTION
  Uses pymobiledevice3 (pure Python, talks to the installed Apple Mobile Device Service).
  Requires on the device: AppSync Unified (rootless / roothide variant matching the jailbreak)
  for unsigned & ad-hoc signed IPAs, OR an IPA signed by Sideloadly / AltStore / a paid account.

.EXAMPLE
  npm run ios:install -- dist\MelodyHub-dev-abc1234.ipa
#>
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$Ipa
)

$ErrorActionPreference = 'Stop'

function Step($message) { Write-Host "[install] $message" -ForegroundColor Cyan }

if (-not (Test-Path -LiteralPath $Ipa)) { throw "IPA not found: $Ipa" }
$ipaPath = (Resolve-Path -LiteralPath $Ipa).Path
if ($ipaPath -notmatch '\.ipa$') { throw "Expected an .ipa file, got: $ipaPath" }
Step "IPA: $ipaPath ($([math]::Round((Get-Item $ipaPath).Length / 1MB, 1)) MB)"

# --- pymobiledevice3 bootstrap -------------------------------------------------
if (-not (Get-Command pymobiledevice3 -ErrorAction SilentlyContinue)) {
  $userBase = python -c "import site; print(site.USER_BASE)"
  $userScripts = Join-Path $userBase 'Scripts'
  $candidate = Join-Path $userScripts 'pymobiledevice3.exe'
  if (-not (Test-Path $candidate)) {
    Step 'installing pymobiledevice3 (pip --user)'
    python -m pip install --user --upgrade pymobiledevice3
    if ($LASTEXITCODE -ne 0) { throw 'pip install failed' }
  }
  $env:Path = "$userScripts;$env:Path"
}

# --- device discovery ----------------------------------------------------------
Step 'checking Apple Mobile Device Service'
$service = Get-Service -Name 'Apple Mobile Device Service' -ErrorAction SilentlyContinue
if (-not $service -or $service.Status -ne 'Running') {
  throw 'Apple Mobile Device Service is not running. Install iTunes / Apple Devices from the Microsoft Store, or start the service.'
}

Step 'connected devices (usbmux)'
$devices = pymobiledevice3 usbmux list 2>&1 | Out-String
Write-Host $devices
if ($devices -match 'No device connected' -or [string]::IsNullOrWhiteSpace($devices)) {
  throw 'No iPhone detected. Connect it over USB, unlock it and tap "Trust This Computer".'
}

# --- install -------------------------------------------------------------------
Step "installing (this takes a minute)"
pymobiledevice3 apps install $ipaPath
if ($LASTEXITCODE -ne 0) {
  Write-Host @'
Install failed. Checklist:
  1. Jailbroken device: make sure the jailbreak is ACTIVE (re-jailbreak after every reboot).
  2. Install AppSync Unified in Sileo/Zebra — the variant matching your jailbreak
     (rootless for rootless jailbreaks, roothide for RootHide). Procicious repo: https://apt.akemi.ai/
  3. Non-jailbroken device: the IPA must be signed (Sidelloadly / AltStore / paid account).
  4. Fallback: copy the IPA to the phone (AirDrop / Files) and install it from Filza.
'@ -ForegroundColor Yellow
  throw 'pymobiledevice3 install failed'
}

Step 'done — look for "MelodyHub" on the home screen.'
