#!/usr/bin/env bash
# Builds a MelodyHub IPA signed with an Apple Developer certificate (paid program).
#
# Required environment (configure as GitHub secrets; see docs/install-signed.md):
#   APPLE_CERT_P12_BASE64            base64 of the .p12 export of an "Apple Development" certificate
#   APPLE_CERT_PASSWORD              password of that .p12
#   APPLE_PROVISION_PROFILE_BASE64   base64 of a .mobileprovision that includes the device (development)
#                                    or an Ad Hoc profile
#   APPLE_TEAM_ID                    optional; read from the profile when absent
#
# The bundle id (com.melodyhub.app in apps/mobile/app.json) must be covered by the profile.
# Usage: scripts/build-ios-signed.sh [dev|release]   (macOS only)
set -euo pipefail

PROFILE="${1:-dev}"
case "$PROFILE" in
  dev) CONFIGURATION="Debug"; EXPORT_METHOD="development" ;;
  release) CONFIGURATION="Release"; EXPORT_METHOD="development" ;;
  *) echo "unknown profile: $PROFILE (expected dev|release)" >&2; exit 2 ;;
esac

: "${APPLE_CERT_P12_BASE64:?APPLE_CERT_P12_BASE64 is required}"
: "${APPLE_CERT_PASSWORD:?APPLE_CERT_PASSWORD is required}"
: "${APPLE_PROVISION_PROFILE_BASE64:?APPLE_PROVISION_PROFILE_BASE64 is required}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/apps/mobile"
WORK_DIR="$ROOT/.build/signed"
OUT_DIR="$ROOT/dist"
SCHEME="MelodyHub"
KEYCHAIN="$WORK_DIR/build.keychain"
KEYCHAIN_PASSWORD="$(uuidgen)"

command -v xcodebuild >/dev/null || { echo "xcodebuild not found — run this on macOS" >&2; exit 1; }
command -v security >/dev/null || { echo "security not found" >&2; exit 1; }

cleanup() {
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true
}
trap cleanup EXIT

rm -rf "$WORK_DIR"
mkdir -p "$WORK_DIR" "$OUT_DIR"
cd "$WORK_DIR"

echo "[sign] provisioning profile"
PROFILE_FILE="$WORK_DIR/profile.mobileprovision"
echo "$APPLE_PROVISION_PROFILE_BASE64" | base64 --decode > "$PROFILE_FILE"
PROFILE_NAME="$(security cms -D -i "$PROFILE_FILE" | plutil -extract Name raw -o - -)"
TEAM_ID="${APPLE_TEAM_ID:-$(security cms -D -i "$PROFILE_FILE" | plutil -extract TeamIdentifier.0 raw -o - -)}"
PROFILE_UUID="$(uuidgen)"
PROFILES_DIR="$HOME/Library/MobileDevice/Provisioning Profiles"
mkdir -p "$PROFILES_DIR"
cp "$PROFILE_FILE" "$PROFILES_DIR/$PROFILE_UUID.mobileprovision"
echo "[sign] profile: $PROFILE_NAME · team: $TEAM_ID"

echo "[sign] temporary keychain"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings -lut 21600 "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security list-keychains -d user -s "$KEYCHAIN" login.keychain
echo "$APPLE_CERT_P12_BASE64" | base64 --decode > "$WORK_DIR/cert.p12"
security import "$WORK_DIR/cert.p12" -k "$KEYCHAIN" -P "$APPLE_CERT_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null
rm -f "$WORK_DIR/cert.p12"

echo "[sign] expo prebuild ($PROFILE, CNG)"
cd "$APP_DIR"
npx expo prebuild --platform ios --clean
WORKSPACE="$(ls -d "$APP_DIR"/ios/*.xcworkspace | head -n 1)"

echo "[sign] archive"
xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration "$CONFIGURATION" \
  -sdk iphoneos \
  -destination "generic/platform=iOS" \
  -archivePath "$WORK_DIR/MelodyHub.xcarchive" \
  DEVELOPMENT_TEAM="$TEAM_ID" \
  CODE_SIGN_STYLE=Manual \
  CODE_SIGN_IDENTITY="Apple Development" \
  PROVISIONING_PROFILE_SPECIFIER="$PROFILE_NAME" \
  -quiet \
  archive

echo "[sign] bundle id"
BUNDLE_ID="$(cd "$ROOT" && node -e "process.stdout.write(require('./apps/mobile/app.json').expo.ios.bundleIdentifier)")"
[ -n "$BUNDLE_ID" ] || { echo "could not read ios.bundleIdentifier from apps/mobile/app.json" >&2; exit 1; }
echo "[sign] bundle id: $BUNDLE_ID"

cat > "$WORK_DIR/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>$EXPORT_METHOD</string>
  <key>signingStyle</key><string>manual</string>
  <key>teamID</key><string>$TEAM_ID</string>
  <key>provisioningProfiles</key>
  <dict><key>$BUNDLE_ID</key><string>$PROFILE_NAME</string></dict>
</dict>
</plist>
PLIST

echo "[sign] export"
xcodebuild -exportArchive \
  -archivePath "$WORK_DIR/MelodyHub.xcarchive" \
  -exportPath "$WORK_DIR/export" \
  -exportOptionsPlist "$WORK_DIR/ExportOptions.plist" \
  -quiet

SIGNED_IPA="$(ls "$WORK_DIR"/export/*.ipa | head -n 1)"
SHA="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo local)"
IPA="$OUT_DIR/MelodyHub-$PROFILE-signed-$SHA.ipa"
cp "$SIGNED_IPA" "$IPA"
ls -lh "$IPA"
echo "[sign] done: $IPA"
